import assert from "node:assert/strict";
import { test } from "node:test";
import { youtubeIdFromLink } from "../shared/youtube.js";

test("YouTube links identify a single video and discard share parameters", () => {
  const id = "M7lc1UVf-VE";
  for (const link of [
    `https://www.youtube.com/watch?v=${id}&list=PLtest`,
    `https://youtu.be/${id}?si=share`,
    `https://m.youtube.com/shorts/${id}`,
    `https://youtube.com/live/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ])
    assert.equal(youtubeIdFromLink(link), id);
  for (const link of [
    "not a URL",
    "https://youtube.com/playlist?list=PLtest",
    "https://youtube.com/@channel",
    `https://youtube.com.example.org/watch?v=${id}`,
    `https://user@youtu.be/${id}`,
    `https://youtu.be:8080/${id}`,
    `http://youtu.be/${id}`,
    "https://youtu.be/short",
  ])
    assert.equal(youtubeIdFromLink(link), undefined);
});
