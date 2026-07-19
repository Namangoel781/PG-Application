"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function Home() {
  const router = useRouter();
  const { me, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/login");
    else router.replace(me.role === "super_admin" ? "/admin" : "/dashboard");
  }, [me, loading, router]);

  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-ink-3">
      Loading…
    </div>
  );
}
