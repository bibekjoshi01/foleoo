import { useState } from "react";
import { Play } from "lucide-react";

export function YouTubeVideo({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="item-video">
      {playing ? (
        <>
          <iframe
            title={`YouTube video for ${title}`}
            src={`https://www.youtube-nocookie.com/embed/${id}?playsinline=1&autoplay=1`}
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
        </>
      ) : (
        <button
          type="button"
          className="button secondary"
          onClick={() => setPlaying(true)}
        >
          <Play size={16} aria-hidden="true" /> Watch Video
        </button>
      )}
    </div>
  );
}
