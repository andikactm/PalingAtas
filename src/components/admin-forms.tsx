"use client";
import { useActionState } from "react";
import { moderate, editCategory, reviewEdit } from "@/app/admin/actions";
import type { Category } from "@/lib/types";
export function RevisionForm({ revision }: { revision: string }) {
  const [state, action, pending] = useActionState(reviewEdit, null);
  return (
    <form className="form-stack" action={action}>
      <input type="hidden" name="revision" value={revision} />
      <label className="field">
        Keputusan
        <select name="approve">
          <option value="yes">Setujui perubahan</option>
          <option value="no">Tolak perubahan</option>
        </select>
      </label>
      <label className="field">
        Alasan audit
        <input name="reason" minLength={5} required />
      </label>
      <button className="button" disabled={pending}>
        Simpan review
      </button>
      {state && <p className="message">{state.error || state.success}</p>}
    </form>
  );
}
export function ModerationForm({
  brand,
  categories,
}: {
  brand: string;
  categories: Category[];
}) {
  const [state, action, pending] = useActionState(moderate, null);
  return (
    <form action={action}>
      <input name="brand" type="hidden" value={brand} />
      <div className="admin-actions">
        <label className="field">
          Tindakan
          <select name="action">
            <option value="approve">Approve</option>
            <option value="reject">Reject</option>
            <option value="suspend">Suspend</option>
            <option value="unsuspend">Unsuspend</option>
            <option value="verify">Verify ownership</option>
            <option value="unverify">Remove verification</option>
            <option value="category">Change category</option>
          </select>
        </label>
        <label className="field">
          Kategori (untuk perubahan kategori)
          <select name="category">
            <option value="">Tidak berubah</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Alasan audit
          <input name="reason" minLength={5} maxLength={1000} required />
        </label>
        <button disabled={pending} className="button">
          Simpan
        </button>
      </div>
      {state && (
        <p className="message" role="status">
          {state.error || state.success}
        </p>
      )}
    </form>
  );
}
export function CategoryForm({ category: c }: { category: Category }) {
  const [state, action, pending] = useActionState(editCategory, null);
  return (
    <form action={action} className="panel form-grid">
      <input type="hidden" name="id" value={c.id} />
      <label className="field">
        Nama
        <input name="name" defaultValue={c.name} required />
      </label>
      <label className="field">
        Urutan
        <input
          name="order"
          type="number"
          defaultValue={c.display_order}
          required
        />
      </label>
      <label className="field full">
        Deskripsi
        <input name="description" defaultValue={c.description} />
      </label>
      <label>
        <input type="checkbox" name="active" defaultChecked={c.is_active} />{" "}
        Aktif
      </label>
      <button disabled={pending} className="button">
        Simpan kategori
      </button>
      {state && <p className="message full">{state.error || state.success}</p>}
    </form>
  );
}
