"use client";
import { useActionState } from "react";
import { requestOtp, verifyOtp } from "@/app/auth/actions";
export function AuthForm() {
  const [state, action, pending] = useActionState(requestOtp, null);
  const [verify, verifyAction, verifying] = useActionState(verifyOtp, null);
  return (
    <div className="panel">
      <form action={action} className="form-stack">
        <label className="field">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            placeholder="nama@bisnismu.id"
            required
          />
        </label>
        <small>Gmail juga boleh. Semua brand punya tempat di sini.</small>
        <button disabled={pending} className="button">
          {pending ? "Mengirim…" : "Kirim kode masuk →"}
        </button>
        {state?.error && (
          <p role="alert" className="message">
            {state.error}
          </p>
        )}
      </form>
      {state?.sent && (
        <form className="form-stack" action={verifyAction}>
          <p className="message success">
            Kode masuk dikirim. Periksa inbox dan folder spam.
          </p>
          <input type="hidden" name="email" value={state.email} />
          <label className="field">
            Kode dari email
            <input
              name="token"
              inputMode="numeric"
              autoComplete="one-time-code"
              minLength={6}
              maxLength={8}
              required
            />
          </label>
          <button className="button" disabled={verifying}>
            {verifying ? "Memverifikasi…" : "Masuk & mulai mendaki ↑"}
          </button>
          {verify?.error && (
            <p className="message" role="alert">
              {verify.error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
