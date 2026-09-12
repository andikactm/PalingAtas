"use client";
import { useState } from "react";
export function ShareAchievement({
  name,
  slug,
}: {
  name: string;
  slug: string;
}) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        className="button button-outline"
        onClick={async () => {
          const url = `${window.location.origin}/brand/${slug}`;
          try {
            if (navigator.share)
              await navigator.share({
                title: `${name} di PalingAtas`,
                text: "Lihat posisi promotional spend brand kami.",
                url,
              });
            else {
              await navigator.clipboard.writeText(url);
              setMessage("Link disalin. Siap dibagikan!");
            }
          } catch {
            setMessage(
              "Berbagi dibatalkan. Kamu juga bisa menyalin URL halaman.",
            );
          }
        }}
      >
        Bagikan pendakian ↗
      </button>
      {message && <p role="status">{message}</p>}
    </>
  );
}
