import { useState } from "react";
import { Play } from "lucide-react";

type VideoProps = { id: string; title: string };

export function YouTubePlayer({
  id,
  title,
  autoplay = false,
}: VideoProps & { autoplay?: boolean }) {
  return (
    <div className="item-video">
      <iframe
        title={`YouTube video for ${title}`}
        src={`https://www.youtube-nocookie.com/embed/${id}?playsinline=1&autoplay=${autoplay ? 1 : 0}`}
        referrerPolicy="strict-origin-when-cross-origin"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
      />
      <a
        href={`https://www.youtube.com/watch?v=${id}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open on YouTube
      </a>
    </div>
  );
}

export function YouTubeVideo({ id, title }: VideoProps) {
  const [playing, setPlaying] = useState(false);
  if (playing) return <YouTubePlayer id={id} title={title} autoplay />;
  return (
    <div className="item-video">
      <button
        type="button"
        className="button secondary"
        onClick={() => setPlaying(true)}
      >
        <Play size={16} aria-hidden="true" /> Watch Video
      </button>
    </div>
  );
}
