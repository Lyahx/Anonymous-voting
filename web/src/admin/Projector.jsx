import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, useLive } from '../api.js';

// Projeksiyonda yalnız katılım QR'ı: sonuç, sayı ve soru gösterilmez.
export default function Projector() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const load = useCallback(() => api(`/admin/rooms/${id}`).then(setData).catch(() => {}), [id]);
  useLive(`/api/admin/rooms/${id}/events`, load, [id]);

  if (!data) return <main className="projector" />;
  const { room, publicUrl } = data;
  const joinUrl = `${publicUrl || location.origin}/r/${room.code}`;

  return (
    <main className="projector">
      <QRCodeSVG className="p-qr" value={joinUrl} size={512} bgColor="#E4DFD3" fgColor="#0E1118" marginSize={3}
        role="img" aria-label={`Katılmak için QR kodu: ${joinUrl}`} />
    </main>
  );
}
