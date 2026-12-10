const MAX_PREVIEWS = 192;
const MAX_RETAINED_TEXT_UNITS = 128_000;

export interface PostPreviewKey {
  message: string;
  editedAt: number;
  signature: string;
}

interface Preview extends PostPreviewKey {
  end: number | null;
  size: number;
}

/** A pane-local, in-memory cache. A null cut means the body fits naturally. */
export function createPostPreviewMemory() {
  const entries = new Map<string, Preview>();
  let textUnits = 0;
  const remove = (postId: string) => {
    const previous = entries.get(postId);
    if (previous) {
      entries.delete(postId);
      textUnits -= previous.size;
    }
  };
  return {
    get(postId: string, key: PostPreviewKey): number | null | undefined {
      const result = entries.get(postId);
      if (!result || result.message !== key.message || result.editedAt !== key.editedAt || result.signature !== key.signature) return undefined;
      entries.delete(postId);
      entries.set(postId, result);
      return result.end;
    },
    set(postId: string, key: PostPreviewKey, end: number | null): void {
      remove(postId);
      const size = key.message.length + key.signature.length;
      if (size > MAX_RETAINED_TEXT_UNITS) return;
      entries.set(postId, { ...key, end, size });
      textUnits += size;
      while (entries.size > MAX_PREVIEWS || textUnits > MAX_RETAINED_TEXT_UNITS) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        remove(oldest.value);
      }
    },
  };
}
