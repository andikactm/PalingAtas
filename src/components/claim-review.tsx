"use client";
import { useActionState } from "react";
import { reviewClaim } from "@/app/admin/actions";
export function ClaimReview({ id }: { id: string }) {
  const [state, action, pending] = useActionState(reviewClaim, null);
  return (
    <form className="form-stack" action={action}>
      <input type="hidden" name="claim" value={id} />
      <label className="field">
        Keputusan klaim
        <select name="approve">
          <option value="no">Tolak</option>
          <option value="yes">Kepemilikan terverifikasi</option>
        </select>
      </label>
      <label className="field">
        Bukti / alasan audit
        <input name="reason" required minLength={5} />
      </label>
      <button className="button" disabled={pending}>
        Simpan keputusan klaim
      </button>
      <p role="status">{state?.error || state?.success}</p>
    </form>
  );
}
