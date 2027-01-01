import { MusicApp } from "@/components/music-app";
import { PlayerProvider } from "@/components/player-provider";

export default function HomePage() {
  return (
    <PlayerProvider>
      <MusicApp previewHint={!process.env.MODAL_API_URL} />
    </PlayerProvider>
  );
}
