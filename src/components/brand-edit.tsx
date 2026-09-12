"use client";
import { useActionState } from "react";
import { requestEdit } from "@/app/dashboard/brand/actions";
export function BrandEdit({
  brand,
  tagline,
  description,
}: {
  brand: string;
  tagline: string;
  description: string;
}) {
  const [state, action, pending] = useActionState(requestEdit, null);
  return (
    <details className="panel">
      <summary>Edit tagline & deskripsi</summary>
      <form action={action} className="form-stack" style={{ marginTop: 20 }}>
        <input type="hidden" name="brand" value={brand} />
        <label className="field">
          Tagline
          <input
            name="tagline"
            defaultValue={tagline}
            minLength={5}
            maxLength={120}
            required
          />
        </label>
        <label className="field">
          Deskripsi
          <textarea
            name="description"
            defaultValue={description}
            minLength={10}
            maxLength={1200}
            rows={4}
            required
          />
        </label>
        <button className="button" disabled={pending}>
          Ajukan perubahan untuk review
        </button>
        {state && (
          <p className="message" role="status">
            {state.error || state.success}
          </p>
        )}
      </form>
    </details>
  );
}
