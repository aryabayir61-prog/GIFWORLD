import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { GifItem, NewGifFormInput } from '../types/gif';
import { validateNewGifInput } from '../utils/gifLogic';

interface AddGifModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddGif: (gif: GifItem) => void;
}

const CATEGORY_OPTIONS: NewGifFormInput['category'][] = [
  'Komedi',
  'Sinema',
  'Oyun',
  'Soyut',
  'Uzay',
  'Retro',
  'Doğa',
  'Sanat',
];

const INITIAL_FORM: NewGifFormInput = {
  title: '',
  url: '',
  category: 'Soyut',
  creatorName: '',
  creatorHandle: '',
  tagsRaw: '',
};

export function AddGifModal({ isOpen, onClose, onAddGif }: AddGifModalProps) {
  const [form, setForm] = useState<NewGifFormInput>(INITIAL_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof NewGifFormInput, string>>>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateNewGifInput(form);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const normalizedHandle = form.creatorHandle.trim().startsWith('@')
      ? form.creatorHandle.trim()
      : `@${form.creatorHandle.trim()}`;

    const tags = form.tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const newItem: GifItem = {
      id: `gif-custom-${Date.now()}`,
      title: form.title.trim(),
      url: form.url.trim(),
      width: 280,
      height: 280,
      category: form.category,
      tags: tags.length > 0 ? tags : [form.category.toLowerCase()],
      creatorName: form.creatorName.trim(),
      creatorHandle: normalizedHandle,
      creatorTitle: 'Topluluk Üreticisi',
      likes: 1,
      isTrending: true,
      createdAt: 'Aralık 2026',
    };

    onAddGif(newItem);
    setForm(INITIAL_FORM);
    setErrors({});
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Yeni GIF Ekle"
        onClick={(e) => e.stopPropagation()}
        className="animate-gif-expand liquid-glass-panel w-full max-w-md rounded-3xl p-6"
      >
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2 className="font-display text-xl font-semibold text-white">
                GIF Ekle
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Pencereyi kapat"
                className="liquid-glass liquid-glass-interactive flex h-8 w-8 items-center justify-center rounded-full text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
              <div>
                <label htmlFor="gif-title" className="block text-xs text-zinc-300 mb-1.5">
                  Başlık
                </label>
                <input
                  id="gif-title"
                  type="text"
                  value={form.title}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, title: e.target.value }));
                    if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
                  }}
                  placeholder="Örn: Gümüş Dalga"
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
                />
                {errors.title && (
                  <p className="mt-1 text-xs text-zinc-300">{errors.title}</p>
                )}
              </div>

              <div>
                <label htmlFor="gif-url" className="block text-xs text-zinc-300 mb-1.5">
                  GIF Bağlantısı
                </label>
                <input
                  id="gif-url"
                  type="url"
                  value={form.url}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, url: e.target.value }));
                    if (errors.url) setErrors((p) => ({ ...p, url: undefined }));
                  }}
                  placeholder="https://... veya /gifs/liquid-mercury.gif"
                  className="w-full rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
                />
                {errors.url && (
                  <p className="mt-1 text-xs text-zinc-300">{errors.url}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="gif-creator" className="block text-xs text-zinc-300 mb-1.5">
                    Oluşturan Adı
                  </label>
                  <input
                    id="gif-creator"
                    type="text"
                    value={form.creatorName}
                    onChange={(e) => {
                      setForm((p) => ({ ...p, creatorName: e.target.value }));
                      if (errors.creatorName) {
                        setErrors((p) => ({ ...p, creatorName: undefined }));
                      }
                    }}
                    placeholder="Ad Soyad"
                    className="w-full rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
                  />
                  {errors.creatorName && (
                    <p className="mt-1 text-xs text-zinc-300">{errors.creatorName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="gif-handle" className="block text-xs text-zinc-300 mb-1.5">
                    Kullanıcı Adı
                  </label>
                  <input
                    id="gif-handle"
                    type="text"
                    value={form.creatorHandle}
                    onChange={(e) => {
                      setForm((p) => ({ ...p, creatorHandle: e.target.value }));
                      if (errors.creatorHandle) {
                        setErrors((p) => ({ ...p, creatorHandle: undefined }));
                      }
                    }}
                    placeholder="@kullanici"
                    className="w-full rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
                  />
                  {errors.creatorHandle && (
                    <p className="mt-1 text-xs text-zinc-300">{errors.creatorHandle}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="gif-category" className="block text-xs text-zinc-300 mb-1.5">
                    Kategori
                  </label>
                  <select
                    id="gif-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        category: e.target.value as NewGifFormInput['category'],
                      }))
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#121216] px-3.5 py-2.5 text-sm text-white focus:border-white/45 focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="gif-tags" className="block text-xs text-zinc-300 mb-1.5">
                    Etiketler (virgülle)
                  </label>
                  <input
                    id="gif-tags"
                    type="text"
                    value={form.tagsRaw}
                    onChange={(e) => setForm((p) => ({ ...p, tagsRaw: e.target.value }))}
                    placeholder="döngü, minimal"
                    className="w-full rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/45 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="liquid-glass liquid-glass-interactive rounded-full px-4 py-2.5 text-xs font-medium text-zinc-200 cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  className="liquid-glass-active rounded-full px-5 py-2.5 text-xs font-semibold cursor-pointer"
                >
                  Yayınla
                </button>
              </div>
            </form>
      </div>
    </div>
  );
}
