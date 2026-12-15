import { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Upload, X, Check, Loader2, Type, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { fetchProductBySlug, uploadDesignImage, deleteDesignImages, MAX_DESIGN_IMAGES } from '@/lib/services';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { formatINR } from '@/lib/utils';
import type { CustomizationData, Product, ProductVariant } from '@/types';

const FONTS = [
  { value: 'serif', label: 'Elegant Serif', css: 'Georgia, serif' },
  { value: 'sans', label: 'Clean Sans', css: 'Helvetica, Arial, sans-serif' },
  { value: 'script', label: 'Handwritten', css: '"Brush Script MT", cursive' },
  { value: 'mono', label: 'Typewriter', css: '"Courier New", monospace' },
];

export function Customize() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToCart } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [variant, setVariant] = useState<ProductVariant | null>(null);
  const [quantity, setQuantity] = useState(1);

  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imagePaths, setImagePaths] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [text, setText] = useState('');
  const [font, setFont] = useState('serif');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('center');
  const [printSide, setPrintSide] = useState('front');
  const [notes, setNotes] = useState('');

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftKey = slug ? `ae-customize-draft:${slug}` : null;

  function saveDraft() {
    if (!draftKey) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ text, font, textAlign, printSide, notes }));
    } catch {
      // sessionStorage unavailable
    }
  }

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setVariant(null);
    setQuantity(1);
    setError(null);
    setUploadError(null);
    try {
      const raw = sessionStorage.getItem(`ae-customize-draft:${slug}`);
      if (raw) {
        const draft = JSON.parse(raw) as Partial<{
          text: string;
          font: string;
          textAlign: 'left' | 'center' | 'right';
          printSide: string;
          notes: string;
        }>;
        if (typeof draft.text === 'string') setText(draft.text);
        if (typeof draft.font === 'string') setFont(draft.font);
        if (draft.textAlign === 'left' || draft.textAlign === 'center' || draft.textAlign === 'right') {
          setTextAlign(draft.textAlign);
        }
        if (typeof draft.printSide === 'string') setPrintSide(draft.printSide);
        if (typeof draft.notes === 'string') setNotes(draft.notes);
      }
    } catch {
      // ignore invalid draft
    }
    (async () => {
      try {
        const p = await fetchProductBySlug(slug);
        setProduct(p);
        if (p) {
          document.title = `Customize ${p.name} — Abhishree Enterprises`;
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    })();
  }, [slug]);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (!user && product) {
      saveDraft();
      navigate('/login?next=' + encodeURIComponent(`/customize/${product.slug}`));
      return;
    }
    const remainingSlots = MAX_DESIGN_IMAGES - imagePaths.length;
    if (remainingSlots <= 0) {
      setUploadError(`Maximum ${MAX_DESIGN_IMAGES} design images allowed per product.`);
      return;
    }
    const selected = Array.from(files).slice(0, remainingSlots);
    setUploading(true);
    setUploadError(
      files.length > remainingSlots
        ? `Only ${MAX_DESIGN_IMAGES} images can be uploaded per product; extra files were skipped.`
        : null
    );
    for (const file of selected) {
      try {
        const { path, url } = await uploadDesignImage(file);
        setImageUrls((prev) => [...prev, url]);
        setImagePaths((prev) => [...prev, path]);
      } catch (err: unknown) {
        setUploadError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
        break;
      }
    }
    setUploading(false);
  }

  function removeImage(index: number) {
    const removedPath = imagePaths[index];
    setImageUrls((prev) => prev.filter((_, i) => i !== index));
    setImagePaths((prev) => prev.filter((_, i) => i !== index));
    if (removedPath) {
      deleteDesignImages([removedPath]);
    }
  }

  async function handleAddToCart() {
    if (!product) return;
    if ((product.product_variants?.length ?? 0) > 0 && !variant) {
      setError('Please select an option before adding to cart.');
      return;
    }
    if (!user) {
      saveDraft();
      navigate('/login?next=' + encodeURIComponent(`/customize/${product.slug}`));
      return;
    }
    setAdding(true);
    setError(null);
    setAdded(false);
    const customization: CustomizationData = {
      imagePaths,
      imageUrls,
      text,
      font,
      textAlign,
      printSide,
      notes,
    };
    try {
      await addToCart(product, variant, quantity, customization, product.base_price + (variant?.price_delta ?? 0));
      if (draftKey) {
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      setAdded(true);
      setTimeout(() => navigate('/cart'), 900);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('sign in')) {
        saveDraft();
        navigate('/login?next=' + encodeURIComponent(`/customize/${product.slug}`));
        return;
      }
      setError(msg || 'Could not add to cart.');
    } finally {
      setAdding(false);
    }
  }

  if (loading) {
    return (
      <div className="container-page grid gap-10 py-14 lg:grid-cols-2">
        <div className="aspect-square animate-pulse bg-beige" />
        <div className="space-y-4 py-4">
          <div className="h-8 w-2/3 animate-pulse bg-beige" />
          <div className="h-52 w-full animate-pulse bg-beige" />
        </div>
      </div>
    );
  }

  if (!product || !product.customizable) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Nothing to customize here</h1>
        <p className="mt-3 text-sm text-charcoal/60">
          This product does not exist or cannot be customized. Pick a customizable product from the shop.
        </p>
        <Link to="/shop" className="btn-primary mt-8">Browse Shop</Link>
      </div>
    );
  }

  const variants = product.product_variants?.slice().sort((a, b) => a.sort_order - b.sort_order) ?? [];
  const variantGroups: Record<string, ProductVariant[]> = {};
  variants.forEach((v) => {
    (variantGroups[v.option_type] ??= []).push(v);
  });
  const unitPrice = product.base_price + (variant?.price_delta ?? 0);
  const overlayFont = FONTS.find((f) => f.value === font)?.css ?? 'Georgia, serif';

  const previewOverlay = (imageUrls[0] || text) && (
    <div className="absolute inset-0 flex flex-col items-center justify-center p-[18%] pointer-events-none">
      {imageUrls[0] && (
        <img
          src={imageUrls[0]}
          alt="Your design preview"
          className="max-h-[55%] max-w-full object-contain shadow-sm"
        />
      )}
      {text && (
        <p
          className={`mt-2 w-full leading-tight text-charcoal ${imageUrls[0] ? 'text-[clamp(10px,2vw,18px)]' : 'text-[clamp(14px,3vw,30px)]'}`}
          style={{
            fontFamily: overlayFont,
            textAlign,
            textShadow: '0 0 6px rgba(255,255,255,0.85)',
          }}
        >
          {text}
        </p>
      )}
    </div>
  );

  return (
    <div className="container-page py-10 sm:py-14">
      <button
        onClick={() => navigate(`/product/${product.slug}`)}
        className="mb-8 inline-flex items-center gap-2 text-[12px] uppercase tracking-widest2 text-charcoal/60 hover:text-charcoal transition-colors"
      >
        <ArrowLeft size={14} /> Back to product
      </button>

      <div className="mb-8">
        <p className="eyebrow mb-3">Customization Studio</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium">{product.name}</h1>
        <p className="mt-2 text-sm text-charcoal/60">Design it here — your artwork, your words, live preview.</p>
      </div>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
        {/* Preview */}
        <div>
          <div className="relative aspect-square w-full overflow-hidden bg-beige lg:sticky lg:top-28">
            {product.product_images?.[0] && (
              <img
                src={product.product_images[0].url}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            )}
            {printSide === 'back' && (
              <span className="absolute left-3 top-3 bg-charcoal/80 px-2.5 py-1 text-[10px] uppercase tracking-widest2 text-ivory">
                Back print placement
              </span>
            )}
            {previewOverlay}
          </div>
          <p className="mt-3 text-center text-xs text-charcoal/50">
            Live preview — your {imageUrls[0] ? 'image' : ''}{imageUrls[0] && text ? ' and ' : ''}{text ? 'text' : ''}{' '}
            {printSide === 'front' ? 'front' : 'back'} placement. Final print is positioned by our design team.
          </p>
        </div>

        {/* Controls */}
        <div className="space-y-9">
          {/* Uploads */}
          <section>
            <h3 className="label-field">1 · Upload your image</h3>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-3 border border-dashed border-charcoal/30 bg-white/60 px-6 py-10 text-center transition-colors hover:border-bronze">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
              {uploading ? (
                <Loader2 size={24} className="animate-spin text-bronze" />
              ) : (
                <Upload size={24} strokeWidth={1.4} className="text-bronze" />
              )}
              <span className="text-sm text-charcoal/70">
                {uploading ? 'Uploading...' : 'Tap to upload photos or designs'}
              </span>
              <span className="text-xs text-charcoal/40">JPG, PNG, WEBP or GIF · up to 10 MB each</span>
            </label>
            {uploadError && <p className="mt-2 text-sm text-red-700">{uploadError}</p>}
            {imageUrls.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-3">
                {imageUrls.map((url, i) => (
                  <div key={url} className="group relative h-20 w-20 border border-charcoal/15">
                    <img src={url} alt={`Upload ${i + 1}`} className="h-full w-full object-cover" />
                    <button
                      onClick={() => removeImage(i)}
                      aria-label={`Remove image ${i + 1}`}
                      className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-charcoal text-ivory opacity-90 hover:bg-red-700"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Custom text */}
          <section>
            <h3 className="label-field flex items-center gap-2"><Type size={13} /> 2 · Add your text</h3>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={60}
              placeholder="A name, a date, a message..."
              className="input-field"
            />
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <label className="label-field">Font</label>
                <select value={font} onChange={(e) => setFont(e.target.value)} className="input-field">
                  {FONTS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-field">Alignment</label>
                <div className="flex gap-1.5">
                  {([
                    { v: 'left', Icon: AlignLeft },
                    { v: 'center', Icon: AlignCenter },
                    { v: 'right', Icon: AlignRight },
                  ] as const).map(({ v, Icon }) => (
                    <button
                      key={v}
                      onClick={() => setTextAlign(v)}
                      aria-label={`Align ${v}`}
                      className={`flex h-11 flex-1 items-center justify-center border transition-colors ${
                        textAlign === v ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/50 hover:border-charcoal'
                      }`}
                    >
                      <Icon size={15} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Product options */}
          {Object.entries(variantGroups).map(([type, opts]) => (
            <section key={type}>
              <h3 className="label-field">3 · Choose {type}</h3>
              <div className="flex flex-wrap gap-2">
                {opts.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVariant(v)}
                    className={`border px-4 py-2 text-sm transition-colors ${
                      variant?.id === v.id ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                    }`}
                  >
                    {v.name}
                    {v.price_delta > 0 && <span className="ml-1 text-[10px] text-charcoal/40">+{formatINR(v.price_delta)}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}

          {/* Print side */}
          <section>
            <h3 className="label-field">4 · Print placement</h3>
            <div className="flex gap-2">
              {['front', 'back'].map((side) => (
                <button
                  key={side}
                  onClick={() => setPrintSide(side)}
                  className={`flex-1 border px-4 py-2.5 text-sm capitalize transition-colors ${
                    printSide === side ? 'border-bronze text-bronze' : 'border-charcoal/20 text-charcoal/70 hover:border-charcoal'
                  }`}
                >
                  {side} print
                </button>
              ))}
            </div>
          </section>

          {/* Notes */}
          <section>
            <h3 className="label-field">5 · Notes for our design team (optional)</h3>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder="Anything specific about placement, crop or colour..."
              className="input-field resize-none"
            />
          </section>

          {/* Summary + add */}
          <section className="border-t border-charcoal/10 pt-7">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-sm text-charcoal/60">Unit price</p>
                <p className="font-serif text-2xl">{formatINR(unitPrice)}</p>
              </div>
              <div className="flex items-center border border-charcoal/20">
                <button onClick={() => setQuantity((q) => Math.max(1, q - 1))} className="px-4 py-3 text-charcoal/60 hover:text-charcoal" aria-label="Decrease quantity">−</button>
                <span className="w-8 text-center text-sm">{quantity}</span>
                <button onClick={() => setQuantity((q) => q + 1)} className="px-4 py-3 text-charcoal/60 hover:text-charcoal" aria-label="Increase quantity">+</button>
              </div>
            </div>
            <button
              onClick={handleAddToCart}
              disabled={adding || (imageUrls.length === 0 && !text.trim())}
              className="btn-primary w-full"
            >
              {added ? <><Check size={15} /> Added to Cart</> : adding ? 'Adding...' : 'Add Customized Product to Cart'}
            </button>
            {imageUrls.length === 0 && !text.trim() && (
              <p className="mt-3 text-center text-xs text-charcoal/50">Upload an image or add text to continue.</p>
            )}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
            <p className="mt-4 text-center text-xs text-charcoal/50">
              Your customization is saved with the order and reviewed by our design team before printing.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
