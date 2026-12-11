import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf, Loader2 } from "lucide-react";
import { API_BASE, extractErrorMessage, parseJsonSafe } from "./api";

export default function Register() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "farmer",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/api/accounts/register/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: form.name,
          email: form.email,
          phone: form.phone,
          password: form.password,
          role: form.role,
        }),
      });

      const data = await parseJsonSafe(response);

      if (response.ok) {
        navigate("/login");
      } else {
        setError(extractErrorMessage(data, "Unable to create account."));
      }
    } catch {
      setError("Unable to connect to server. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f2e8] px-5 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-[#e5dfcf] bg-white p-8 shadow-xl md:p-10">
        <Link to="/" className="mb-7 flex items-center justify-center gap-2">
          <Leaf className="h-9 w-9 text-[#315d3d]" />
          <span className="text-3xl font-bold text-[#203d2e]">ELVORA</span>
        </Link>

        <h1 className="text-center text-3xl font-bold text-[#203d2e]">
          Create Account
        </h1>

        <p className="mt-2 text-center text-gray-500">
          Join the ELVORA trading community
        </p>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="mt-7 space-y-4">
          <input
            name="name"
            required
            value={form.name}
            onChange={handleChange}
            placeholder="Username / Full Name"
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
          />

          <input
            type="email"
            name="email"
            required
            value={form.email}
            onChange={handleChange}
            placeholder="Email Address"
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
          />

          <input
            type="tel"
            name="phone"
            required
            value={form.phone}
            onChange={handleChange}
            placeholder="Phone Number"
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
          />

          <select
            name="role"
            value={form.role}
            onChange={handleChange}
            className="w-full rounded-xl border border-[#d6cfb8] bg-white px-4 py-3 outline-none focus:border-[#315d3d]"
          >
            <option value="farmer">Farmer</option>
            <option value="buyer">Buyer</option>
          </select>

          <input
            type="password"
            name="password"
            required
            minLength={8}
            value={form.password}
            onChange={handleChange}
            placeholder="Password (minimum 8 characters)"
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
          />

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#315d3d] py-3 font-bold text-white hover:bg-[#203d2e] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                Creating Account...
              </>
            ) : (
              "Create Account"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-500">
          Already have an account?{" "}
          <Link to="/login" className="font-bold text-[#315d3d]">
            Sign In
          </Link>
        </p>

        <Link to="/" className="mt-5 block text-center text-sm text-gray-500">
          ← Back to Home
        </Link>
      </div>
    </div>
  );
}
