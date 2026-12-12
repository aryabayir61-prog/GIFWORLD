export type GifCategory =
  | 'Trend'
  | 'Sana Özel'
  | 'Tümü'
  | 'Komedi'
  | 'Sinema'
  | 'Oyun'
  | 'Soyut'
  | 'Uzay'
  | 'Retro'
  | 'Doğa'
  | 'Sanat';

export type AppViewMode = 'explore' | 'favorites' | 'liked';

export type GifSource = 'Tenor' | 'GIPHY' | 'GIFWORLD';

export interface GifItem {
  id: string;
  title: string;
  url: string;
  previewUrl?: string;
  width: number;
  height: number;
  category: Exclude<GifCategory, 'Trend' | 'Sana Özel' | 'Tümü'>;
  tags: string[];
  creatorName: string;
  creatorHandle: string;
  creatorTitle: string;
  creatorAvatar?: string;
  source?: GifSource;
  externalUrl?: string;
  likes: number;
  isTrending: boolean;
  createdAt: string;
}

export interface NewGifFormInput {
  title: string;
  url: string;
  category: Exclude<GifCategory, 'Trend' | 'Sana Özel' | 'Tümü'>;
  creatorName: string;
  creatorHandle: string;
  tagsRaw: string;
}
