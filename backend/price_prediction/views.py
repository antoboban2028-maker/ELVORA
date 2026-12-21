from collections import defaultdict

from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .ml_engine import (
    SUPPORTED_GRADES,
    ModelNotTrainedError,
    get_price_model_status,
    predict_cardamom_price,
    predict_grade_benchmarks,
    train_and_evaluate_price_model,
)
from .models import HistoricalAuctionPrice
from .serializers import (
    HistoricalAuctionPriceSerializer,
    PricePredictionRequestSerializer,
)


def _get_role(user) -> str:
    if user.is_superuser:
        return 'admin'
    profile = getattr(user, 'profile', None)
    return profile.role if profile else 'farmer'


def _apply_record_filters(queryset, params):
    grade = params.get('grade', '').strip()
    location = params.get('location', '').strip()
    start_date = params.get('start_date', '').strip()
    end_date = params.get('end_date', '').strip()
    search = params.get('search', '').strip()

    if grade and grade.lower() != 'all':
        queryset = queryset.filter(grade__iexact=grade)
    if location and location.lower() != 'all':
        queryset = queryset.filter(location__icontains=location)
    if start_date:
        parsed_start = parse_date(start_date)
        if parsed_start:
            queryset = queryset.filter(auction_date__gte=parsed_start)
    if end_date:
        parsed_end = parse_date(end_date)
        if parsed_end:
            queryset = queryset.filter(auction_date__lte=parsed_end)
    if search:
        queryset = queryset.filter(
            Q(location__icontains=search)
            | Q(lot_reference__icontains=search)
            | Q(grade__icontains=search)
        )
    return queryset


class PriceOverviewAndReportsView(APIView):
    """Provide historical price reports, grade comparisons, trends, and model status."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        model_status = get_price_model_status()
        qs = _apply_record_filters(
            HistoricalAuctionPrice.objects.all(),
            request.query_params,
        ).order_by('auction_date', 'id')

        records = list(qs)
        all_locations = sorted({
            loc.strip()
            for loc in HistoricalAuctionPrice.objects.values_list('location', flat=True)
            if loc and loc.strip()
        })

        # Per-grade statistics across filtered records
        grade_buckets = {g: [] for g in SUPPORTED_GRADES}
        loc_buckets = defaultdict(list)
        date_grade_buckets = defaultdict(list)

        for rec in records:
            price = float(rec.actual_price_per_kg)
            qty = float(rec.quantity_kg)
            grade_buckets.setdefault(rec.grade, []).append(rec)
            loc_buckets[rec.location.strip() or 'Unspecified'].append(rec)
            date_grade_buckets[(str(rec.auction_date), rec.grade)].append((price, qty))

        grade_summary = []
        for g in SUPPORTED_GRADES:
            bucket = grade_buckets.get(g, [])
            if bucket:
                prices = [float(r.actual_price_per_kg) for r in bucket]
                qtys = [float(r.quantity_kg) for r in bucket]
                latest = bucket[-1]
                grade_summary.append({
                    'grade': g,
                    'count': len(bucket),
                    'avg_price': round(sum(prices) / len(prices), 2),
                    'min_price': round(min(prices), 2),
                    'max_price': round(max(prices), 2),
                    'total_quantity_kg': round(sum(qtys), 2),
                    'latest_price': round(float(latest.actual_price_per_kg), 2),
                    'latest_date': str(latest.auction_date),
                })
            else:
                grade_summary.append({
                    'grade': g,
                    'count': 0,
                    'avg_price': None,
                    'min_price': None,
                    'max_price': None,
                    'total_quantity_kg': 0,
                    'latest_price': None,
                    'latest_date': None,
                })

        location_summary = []
        for loc_name in sorted(loc_buckets.keys()):
            bucket = loc_buckets[loc_name]
            prices = [float(r.actual_price_per_kg) for r in bucket]
            qtys = [float(r.quantity_kg) for r in bucket]
            location_summary.append({
                'location': loc_name,
                'count': len(bucket),
                'avg_price': round(sum(prices) / len(prices), 2),
                'min_price': round(min(prices), 2),
                'max_price': round(max(prices), 2),
                'total_quantity_kg': round(sum(qtys), 2),
            })

        daily_grade_trends = []
        for (d_str, g_name), vals in sorted(date_grade_buckets.items()):
            prices = [p for p, _ in vals]
            qtys = [q for _, q in vals]
            daily_grade_trends.append({
                'auction_date': d_str,
                'grade': g_name,
                'avg_price': round(sum(prices) / len(prices), 2),
                'total_quantity_kg': round(sum(qtys), 2),
                'record_count': len(vals),
            })

        all_prices = [float(r.actual_price_per_kg) for r in records]
        all_qtys = [float(r.quantity_kg) for r in records]
        filtered_summary = {
            'total_records': len(records),
            'total_quantity_kg': round(sum(all_qtys), 2),
            'avg_price': round(sum(all_prices) / len(all_prices), 2) if all_prices else None,
            'min_price': round(min(all_prices), 2) if all_prices else None,
            'max_price': round(max(all_prices), 2) if all_prices else None,
        }

        bench_loc = request.query_params.get('benchmark_location', '').strip() or None
        raw_qty = request.query_params.get('benchmark_quantity', '').strip()
        try:
            bench_qty = float(raw_qty) if raw_qty else None
            if bench_qty is not None and bench_qty <= 0:
                bench_qty = None
        except ValueError:
            bench_qty = None

        grade_predicted_benchmarks = predict_grade_benchmarks(
            location=bench_loc,
            quantity_kg=bench_qty,
        )

        return Response({
            'user_role': _get_role(request.user),
            **model_status,
            'filtered_summary': filtered_summary,
            'locations': all_locations,
            'grade_summary': grade_summary,
            'grade_predicted_benchmarks': grade_predicted_benchmarks,
            'location_summary': location_summary,
            'trend_series': daily_grade_trends,
        })


class PredictPriceAPIView(APIView):
    """Run trained regression inference for cardamom price/kg, total value, and explanation."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PricePredictionRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        v = serializer.validated_data
        moisture = float(v['moisture_pct']) if v['moisture_pct'] is not None else None
        try:
            result = predict_cardamom_price(
                grade=v['grade'],
                quantity_kg=float(v['quantity_kg']),
                location=v['location'],
                moisture_pct=moisture,
                prediction_month=v.get('prediction_month'),
            )
            return Response(result, status=status.HTTP_200_OK)
        except ModelNotTrainedError as exc:
            status_payload = get_price_model_status()
            status_payload['error'] = str(exc)
            return Response(status_payload, status=status.HTTP_503_SERVICE_UNAVAILABLE)


class AdminHistoricalPriceListCreateView(generics.ListCreateAPIView):
    """Admin: list filtered historical auction records and add new verified records."""

    serializer_class = HistoricalAuctionPriceSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        return _apply_record_filters(
            HistoricalAuctionPrice.objects.select_related('created_by').order_by('-auction_date', '-id'),
            self.request.query_params,
        )

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class AdminHistoricalPriceDetailView(APIView):
    """Admin: inspect, update, or delete an existing historical auction price record."""

    permission_classes = [IsAdminUser]

    def get(self, request, pk):
        record = get_object_or_404(HistoricalAuctionPrice, pk=pk)
        return Response(HistoricalAuctionPriceSerializer(record).data)

    def _update(self, request, pk, partial):
        record = get_object_or_404(HistoricalAuctionPrice, pk=pk)
        serializer = HistoricalAuctionPriceSerializer(
            record,
            data=request.data,
            partial=partial,
        )
        if serializer.is_valid():
            serializer.save()
            return Response({
                'message': 'Historical auction price record updated successfully.',
                'record': serializer.data,
            })
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def patch(self, request, pk):
        return self._update(request, pk, partial=True)

    def put(self, request, pk):
        return self._update(request, pk, partial=False)

    def delete(self, request, pk):
        record = get_object_or_404(HistoricalAuctionPrice, pk=pk)
        record.delete()
        return Response({'message': 'Historical auction price record deleted successfully.'})


class AdminTrainPriceModelView(APIView):
    """Admin: inspect historical auction records, train/evaluate regressors, and persist model."""

    permission_classes = [IsAdminUser]

    def post(self, request):
        try:
            out = train_and_evaluate_price_model()
            return Response({
                'message': f"Price prediction model ({out['metadata']['algorithm']}) trained and evaluated successfully.",
                'model_trained': True,
                'model_info': out['metadata'],
            }, status=status.HTTP_200_OK)
        except ValueError as exc:
            return Response(
                {'error': str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
