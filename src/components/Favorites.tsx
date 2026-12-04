"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KEYS, readKey, writeKey } from "@/lib/storage";
import { MODALITIES, MODALITY_IDS, type ModalityId } from "@/domain/modalities";
import { ModalityAvatar } from "./ContestBits";

function load(): ModalityId[] {
  try {
    const raw = JSON.parse(readKey(KEYS.favorites) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is ModalityId => (MODALITY_IDS as readonly string[]).includes(x)) : [];
  } catch {
    return [];
  }
}

export function useFavorites() {
  const [favs, setFavs] = useState<ModalityId[]>([]);
  useEffect(() => setFavs(load()), []);
  const toggle = (id: ModalityId) => {
    const next = favs.includes(id) ? favs.filter((f) => f !== id) : [...favs, id];
    setFavs(next);
    writeKey(KEYS.favorites, JSON.stringify(next));
  };
  return { favs, toggle };
}

export function FavoriteToggle({ id }: { id: ModalityId }) {
  const { favs, toggle } = useFavorites();
  const on = favs.includes(id);
  return (
    <button type="button" className="btn btn--outline" aria-pressed={on} onClick={() => toggle(id)}>
      <span aria-hidden="true">{on ? "★" : "☆"}</span> {on ? "Favorita" : "Favoritar"}
    </button>
  );
}

export function FavoritesStrip() {
  const { favs } = useFavorites();
  if (favs.length === 0) {
    return (
      <p className="muted small" style={{ margin: 0 }}>
        Toque em ☆ Favoritar na página de uma modalidade para vê-la aqui.
      </p>
    );
  }
  return (
    <div className="chips">
      {favs.map((id) => (
        <Link key={id} href={`/loterias/${id}`} className="chip">
          <ModalityAvatar modality={MODALITIES[id]} /> {MODALITIES[id].name}
        </Link>
      ))}
    </div>
  );
}
