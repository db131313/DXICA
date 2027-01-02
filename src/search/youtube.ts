import { LIMITS } from "@/config/limits";
import { youtubeStill } from "./images";
import { readJson } from "./http";
import type { FoundCard } from "./types";

/** The official YouTube Data API. Each call costs one of the 10,000 free units a day. YouTube's website and feeds are never read. */
const API = "https://www.googleapis.com/youtube/v3";

export class YoutubeMissing extends Error {}

type Snippet = { title?: string; publishedAt?: string; channelTitle?: string; resourceId?: { videoId?: string } };

const ask = <T>(path: string, key: string, signal: AbortSignal) => readJson<T>(`${API}/${path}`, signal, { "X-Goog-Api-Key": key });

export async function youtubeChannelVideos(handle: string, key: string, signal: AbortSignal): Promise<FoundCard[]> {
  const name = encodeURIComponent(handle);
  let uploads = "";
  for (const who of /^UC[\w-]{22}$/.test(handle) ? [`id=${name}`] : [`forHandle=%40${name}`, `forUsername=${name}`]) {
    const found = await ask<{ items?: { contentDetails?: { relatedPlaylists?: { uploads?: string } } }[] }>(`channels?part=contentDetails&${who}`, key, signal);
    uploads = found.items?.[0]?.contentDetails?.relatedPlaylists?.uploads ?? "";
    if (uploads) break;
  }
  if (!uploads) throw new YoutubeMissing("No such channel.");
  const list = await ask<{ items?: { snippet?: Snippet; contentDetails?: { videoPublishedAt?: string } }[] }>(`playlistItems?part=snippet,contentDetails&maxResults=${LIMITS.accountPosts}&playlistId=${encodeURIComponent(uploads)}`, key, signal);
  return (list.items ?? []).flatMap(({ snippet, contentDetails }) => {
    const id = snippet?.resourceId?.videoId;
    if (!id) return [];
    return [{ sourceType: "youtube", externalId: id, kind: "video" as const, url: `https://www.youtube.com/watch?v=${id}`, title: snippet.title || "Video", by: snippet.channelTitle ?? "", ...youtubeStill(id), publishedAt: contentDetails?.videoPublishedAt ?? snippet.publishedAt }];
  });
}

/** Current details of up to 50 videos. A video that is private or gone is not in the answer. */
export async function youtubeVideos(ids: string[], key: string, signal: AbortSignal): Promise<Map<string, { title: string; by: string }>> {
  const found = await ask<{ items?: { id: string; snippet?: Snippet }[] }>(`videos?part=snippet&id=${ids.map(encodeURIComponent).join(",")}`, key, signal);
  if (!Array.isArray(found.items)) throw new Error("YouTube sent no list.");
  return new Map(found.items.map((row) => [row.id, { title: row.snippet?.title || "Video", by: row.snippet?.channelTitle ?? "" }]));
}
