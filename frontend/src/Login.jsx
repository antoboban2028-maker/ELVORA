import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf, Loader2 } from "lucide-react";
import { API_BASE, clearAuthTokens } from "./api";

export default function Login() {
  const [form, setForm] = useState({
    username: "",
    password: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/api/accounts/login/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.detail || "Invalid username or password.");
        return;
      }

      localStorage.setItem("access_token", data.access);
      localStorage.setItem("refresh_token", data.refresh);

      const profileResponse = await fetch(`${API_BASE}/api/accounts/profile/`, {
        headers: {
          Authorization: `Bearer ${data.access}`,
        },
      });

      if (!profileResponse.ok) {
        throw new Error("Unable to identify user role.");
      }

      const user = await profileResponse.json();

      if (user.role === "admin") {
        navigate("/admin-dashboard");
      } else if (user.role === "farmer" || user.role === "buyer") {
        navigate("/dashboard");
      } else {
        throw new Error("Unknown user role.");
      }
    } catch (err) {
      clearAuthTokens();
      setError(err.message || "Unable to connect to server.");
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
          Welcome Back
        </h1>

        <p className="mt-2 text-center text-gray-500">
          Sign in to your ELVORA account
        </p>

        {error && (
          <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-7 space-y-4">
          <input
            type="text"
            name="username"
            required
            value={form.username}
            onChange={handleChange}
            placeholder="Username"
            className="w-full rounded-xl border border-[#d6cfb8] px-4 py-3 outline-none focus:border-[#315d3d]"
          />

          <input
            type="password"
            name="password"
            required
            value={form.password}
            onChange={handleChange}
            placeholder="Password"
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
                Signing In...
              </>
            ) : (
              "Sign In"
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-500">
          Don&apos;t have an account?{" "}
          <Link to="/register" className="font-bold text-[#315d3d]">
            Create Account
          </Link>
        </p>

        <Link to="/" className="mt-5 block text-center text-sm text-gray-500">
          ← Back to Home
        </Link>
      </div>
    </div>
  );
}
