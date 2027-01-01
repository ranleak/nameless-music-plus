export interface DemoTrackSeed {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  duration: number;
  codec: string;
  container: string;
  bitrate: number;
  sampleRate: number;
  bitDepth: number | null;
  channels: number;
  fileSize: number;
  streamUrl: string;
  artwork: string | null;
  accent: string;
  lossless: boolean;
  source: string;
  playCount: number;
  createdAt: Date;
}

const accents = ["#fa3155", "#7c5cff", "#00a889", "#e87924", "#3478f6", "#d64cb8", "#bd3d32", "#607d8b"];
const durations = [372, 424, 329, 306, 330, 291, 317, 333];

/** Public SoundHelix files are used only by the local adapter. Modal never seeds these. */
export const demoTracks: DemoTrackSeed[] = durations.map((duration, index) => ({
  id: `preview-soundhelix-${index + 1}`,
  title: `SoundHelix Song ${index + 1}`,
  artist: "SoundHelix",
  album: `Song ${index + 1} — Single`,
  genre: index % 3 === 0 ? "Electronic" : index % 3 === 1 ? "Synth" : "Instrumental",
  year: null,
  duration,
  codec: "MP3",
  container: "MP3",
  bitrate: 128000,
  sampleRate: 44100,
  bitDepth: null,
  channels: 2,
  fileSize: 0,
  streamUrl: `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${index + 1}.mp3`,
  artwork: null,
  accent: accents[index],
  lossless: false,
  source: "preview-stream",
  playCount: 0,
  createdAt: new Date(Date.UTC(2027, 0, 24 - index * 2, 12 + index)),
}));
