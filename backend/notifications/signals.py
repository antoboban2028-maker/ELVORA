from django.db import transaction
from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from dryers.models import Dryer, DryerBooking
from lots.models import Bid, Lot
from payments.models import PaymentTransaction

from . import services


@receiver(pre_save, sender=Lot)
def capture_lot_previous_state(sender, instance, **kwargs):
    if instance.pk:
        instance._notif_prev = (
            Lot.objects.filter(pk=instance.pk)
            .values('status', 'payment_status', 'auction_end_time', 'winner_id')
            .first()
        )
    else:
        instance._notif_prev = None


@receiver(post_save, sender=Lot)
def notify_lot_events(sender, instance, created, **kwargs):
    lot_id = instance.pk
    prev_state = getattr(instance, '_notif_prev', None)
    saved_state = {
        'status': instance.status,
        'payment_status': instance.payment_status,
        'auction_end_time': instance.auction_end_time,
        'winner_id': instance.winner_id,
        'winning_bid': instance.winning_bid,
    }
    transaction.on_commit(
        lambda: services.handle_lot_post_save(lot_id, created, prev_state, saved_state)
    )


@receiver(post_save, sender=Bid)
def notify_bid_events(sender, instance, created, **kwargs):
    if not created:
        return
    bid_id = instance.pk
    transaction.on_commit(lambda: services.handle_bid_created(bid_id))


@receiver(pre_save, sender=PaymentTransaction)
def capture_payment_tx_previous_state(sender, instance, **kwargs):
    if instance.pk:
        instance._notif_prev = (
            PaymentTransaction.objects.filter(pk=instance.pk)
            .values('status')
            .first()
        )
    else:
        instance._notif_prev = None


@receiver(post_save, sender=PaymentTransaction)
def notify_payment_tx_events(sender, instance, created, **kwargs):
    tx_id = instance.pk
    prev_state = getattr(instance, '_notif_prev', None)
    saved_state = {
        'status': instance.status,
        'admin_remarks': instance.admin_remarks,
    }
    transaction.on_commit(
        lambda: services.handle_payment_tx_post_save(tx_id, created, prev_state, saved_state)
    )


@receiver(pre_save, sender=Dryer)
def capture_dryer_previous_state(sender, instance, **kwargs):
    if instance.pk:
        instance._notif_prev = (
            Dryer.objects.filter(pk=instance.pk)
            .values('status')
            .first()
        )
    else:
        instance._notif_prev = None


@receiver(post_save, sender=Dryer)
def notify_dryer_events(sender, instance, created, **kwargs):
    dryer_id = instance.pk
    prev_state = getattr(instance, '_notif_prev', None)
    saved_state = {
        'status': instance.status,
        'admin_remarks': instance.admin_remarks,
    }
    transaction.on_commit(
        lambda: services.handle_dryer_post_save(dryer_id, created, prev_state, saved_state)
    )


@receiver(pre_save, sender=DryerBooking)
def capture_booking_previous_state(sender, instance, **kwargs):
    if instance.pk:
        instance._notif_prev = (
            DryerBooking.objects.filter(pk=instance.pk)
            .values('status')
            .first()
        )
    else:
        instance._notif_prev = None


@receiver(post_save, sender=DryerBooking)
def notify_booking_events(sender, instance, created, **kwargs):
    booking_id = instance.pk
    prev_state = getattr(instance, '_notif_prev', None)
    saved_state = {
        'status': instance.status,
        'owner_remarks': instance.owner_remarks,
    }
    transaction.on_commit(
        lambda: services.handle_booking_post_save(booking_id, created, prev_state, saved_state)
    )
