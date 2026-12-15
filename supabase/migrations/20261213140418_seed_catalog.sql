/*
# Seed categories, products, variants, coupons, FAQs

1. Purpose
   Populates the storefront with the launch catalog for Abhishree Enterprises:
   6 categories and 14 products with gallery images and variants
   (sizes, colours, capacities), 3 coupon codes and 6 FAQs.
   No fake reviews or testimonials are seeded — those sections stay empty
   until genuine customer feedback exists.

2. Data
   - categories: custom-clothing, personalized-mugs, bottles-drinkware,
     photo-gifts, accessories, more-gifts
   - products: tees, shirts, mugs, bottles, frames, cushions, lamps,
     keychains, hampers, calendars
   - coupons: WELCOME10 (10% off, min 499), FIRSTGIFT100 (Rs 100 off, min 999),
     FESTIVE15 (15% off, min 1499)

3. Notes
   All inserts are idempotent via ON CONFLICT on unique slugs/codes.
*/

INSERT INTO categories (slug, name, description, image_url, sort_order) VALUES
  ('custom-clothing', 'Custom Clothing', 'T-shirts and shirts printed with your designs, photos and words.', 'https://images.pexels.com/photos/12025472/pexels-photo-12025472.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 1),
  ('personalized-mugs', 'Personalized Mugs', 'Ceramic and magic mugs carrying your photos, names and messages.', 'https://images.pexels.com/photos/6800937/pexels-photo-6800937.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 2),
  ('bottles-drinkware', 'Bottles & Drinkware', 'Steel bottles and flasks, engraved and printed to be yours alone.', 'https://images.pexels.com/photos/7815021/pexels-photo-7815021.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 3),
  ('photo-gifts', 'Photo Gifts', 'Frames, cushions and lamps that turn favourite photos into keepsakes.', 'https://images.pexels.com/photos/10252177/pexels-photo-10252177.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 4),
  ('accessories', 'Personalized Accessories', 'Keychains and everyday accessories, engraved with what matters.', 'https://images.pexels.com/photos/35101964/pexels-photo-35101964.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 5),
  ('more-gifts', 'More Gifts', 'Hampers, calendars and curated collections for every celebration.', 'https://images.pexels.com/photos/5872362/pexels-photo-5872362.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 6)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO products (slug, name, tagline, description, specifications, category_id, base_price, mrp, customizable, featured, stock) VALUES
  ('signature-personalized-cotton-tee', 'Signature Personalized Cotton Tee', 'Your design, your words. 180 GSM bio-washed cotton.',
   'A premium 180 GSM bio-washed cotton tee, printed with your photograph, artwork or text using high-density transfer printing that survives wash after wash. Choose front or back placement, add a name or a line of text, and pick from five classic colours.',
   '• 180 GSM bio-washed combed cotton\n• High-density transfer print, wash-safe\n• Unisex regular fit\n• Front and back print options\n• Country of origin: India',
   (SELECT id FROM categories WHERE slug='custom-clothing'), 649, 899, true, true, 120),
  ('premium-photo-print-shirt', 'Premium Photo-Print Shirt', 'A full-size photograph, printed edge to edge.',
   'Our premium line shirt in a soft poly-cotton blend, ideal for large photographs and detailed artwork. A thoughtful gift for birthdays, anniversaries and farewell batches.',
   '• Poly-cotton blend, 160 GSM\n• Large-format photo printing\n• Spread collar, full sleeves\n• Individual poly-bag packaging',
   (SELECT id FROM categories WHERE slug='custom-clothing'), 1199, 1499, true, false, 60),
  ('custom-couple-tee-set', 'Custom Couple Tee Set', 'Two tees, one story — printed for the two of you.',
   'A matched pair of personalized cotton tees for couples — add a shared photograph, complementary text or inside jokes. Sold as a set of two.',
   '• Set of 2 cotton tees, 180 GSM\n• Matching or mix-and-match sizes\n• Front & back print options\n• Gift-ready box packaging',
   (SELECT id FROM categories WHERE slug='custom-clothing'), 1299, 1699, true, true, 40),
  ('classic-personalized-ceramic-mug', 'Classic Personalized Ceramic Mug', 'Photo, name, message — fired onto fine ceramic.',
   'A 325 ml fine ceramic mug with your photograph and message sublimated into the coating, so the print never peels or fades. Microwave and dishwasher safe.',
   '• 325 ml fine ceramic\n• Sublimation print, fade-resistant\n• Microwave & dishwasher safe\n• Secure foam gift box',
   (SELECT id FROM categories WHERE slug='personalized-mugs'), 399, 549, true, true, 200),
  ('magic-color-changing-mug', 'Magic Color-Changing Mug', 'Black until hot tea reveals your photo.',
   'A heat-sensitive matte black mug that reveals your photograph and message when filled with a hot beverage. A reveal-worthy gift.',
   '• 325 ml ceramic, matte black finish\n• Heat-reveal sublimation print\n• Hand wash recommended\n• Comes in protective gift box',
   (SELECT id FROM categories WHERE slug='personalized-mugs'), 549, 749, true, false, 80),
  ('stainless-steel-photo-bottle', 'Stainless Steel Photo Bottle', 'Your photo on 750 ml of everyday hydration.',
   'A 750 ml vacuum-insulated stainless steel bottle with UV-printed photographs and names. Keeps drinks cold for 12 hours and hot for 6.',
   '• 750 ml, double-wall vacuum insulation\n• 304 food-grade stainless steel\n• UV-cured print, scratch resistant\n• Leak-proof screw cap',
   (SELECT id FROM categories WHERE slug='bottles-drinkware'), 749, 999, true, true, 150),
  ('insulated-traveller-flask', 'Insulated Traveller Flask', 'Leak-proof, office-ready, personalised.',
   'A sleek 500 ml insulated flask for desks and dashboards, personalised with initials, a name or a small emblem print.',
   '• 500 ml, copper-coated insulation\n• Powder-coated matte exterior\n• Engraving or print options\n• BPA free',
   (SELECT id FROM categories WHERE slug='bottles-drinkware'), 899, 1099, true, false, 90),
  ('wooden-photo-frame', 'Wooden Photo Frame', 'A photograph, set in solid sheesham.',
   'A solid sheesham wood frame, laser-engraved with names, dates or a short message around your chosen photograph. Table-top or wall mount.',
   '• Solid sheesham wood, hand-finished\n• A4 and 8x8 inch sizes\n• Laser engraving + photo print\n• Table-top & wall mount hooks',
   (SELECT id FROM categories WHERE slug='photo-gifts'), 599, 799, true, true, 100),
  ('personalized-photo-cushion', 'Personalized Photo Cushion', 'A hug, printed on both sides.',
   'A 12x12 inch filled cushion with your photograph printed on scatter-proof satin fabric — front and back printing available.',
   '• 12 x 12 inch, hollow-fibre filling\n• Satin print fabric, both sides\n• Removable washable cover\n• Vacuum-packed shipping',
   (SELECT id FROM categories WHERE slug='photo-gifts'), 649, 849, true, false, 70),
  ('custom-photo-lamp', 'Custom Photo Lamp', 'Your photo, glowing on acrylic.',
   'A night-lamp with your photograph engraved on optical acrylic over a warm LED base — a showpiece gift for bedrooms and desks.',
   '• Optical acrylic panel, 15 cm\n• Warm LED base, USB powered\n• Engraved photo + message\n• 1-year LED warranty',
   (SELECT id FROM categories WHERE slug='photo-gifts'), 1499, 1899, true, true, 35),
  ('engraved-metal-keychain', 'Engraved Metal Keychain', 'Names and dates, etched in brushed steel.',
   'A brushed stainless steel keychain precision-etched with names, dates or handwriting samples. Gift-box included.',
   '• Brushed 304 stainless steel\n• Precision laser etching\n• 5.5 cm, 28 g\n• Gift box included',
   (SELECT id FROM categories WHERE slug='accessories'), 249, 349, true, false, 300),
  ('custom-name-acrylic-keychain', 'Custom Name Acrylic Keychain', 'Photo and name in crisp acrylic.',
   'A lightweight acrylic keychain printed edge-to-edge with a photograph and name — a small gift that gets used daily.',
   '• 4 mm clear acrylic\n• Full-colour UV print, both sides\n• Split-ring attachment\n• Ships in sleeve pack',
   (SELECT id FROM categories WHERE slug='accessories'), 199, 299, true, false, 400),
  ('personalized-gift-hamper-box', 'Personalized Gift Hamper Box', 'Mug, tee, keychain — one story, boxed.',
   'A curated hamper that combines a personalized mug, a customized tee and an engraved keychain in one premium box — for festivals, weddings and farewells.',
   '• Personalized mug + tee + keychain\n• Premium rigid gift box with sleeve\n• Personalised message card\n• Individual customization for each item',
   (SELECT id FROM categories WHERE slug='more-gifts'), 1999, 2499, true, true, 25),
  ('custom-desk-calendar', 'Custom Desk Calendar', 'Twelve months, twelve memories.',
   'A wooden-stand desk calendar with a photograph and caption for every month — a gift that stays on the desk all year.',
   '• 12 leaves, 300 GSM matte stock\n• Sheesham wood stand\n• 4 x 6 inch leaves\n• Own photos & captions',
   (SELECT id FROM categories WHERE slug='more-gifts'), 499, 649, true, false, 60)
ON CONFLICT (slug) DO NOTHING;

-- variants: sizes for apparel, colours for mugs, capacities for bottles
INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('Small','size',0::numeric,20,1),
  ('Medium','size',0::numeric,30,2),
  ('Large','size',0::numeric,30,3),
  ('XL','size',0::numeric,20,4),
  ('XXL','size',50::numeric,10,5)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug = 'signature-personalized-cotton-tee'
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('Small','size',0::numeric,10,1),
  ('Medium','size',0::numeric,15,2),
  ('Large','size',0::numeric,15,3),
  ('XL','size',0::numeric,10,4),
  ('XXL','size',50::numeric,5,5)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug IN ('premium-photo-print-shirt','custom-couple-tee-set')
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('White','colour',0::numeric,50,1),
  ('Black','colour',0::numeric,50,2),
  ('Ivory','colour',0::numeric,30,3)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug = 'classic-personalized-ceramic-mug'
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('500 ml','capacity',0::numeric,40,1),
  ('750 ml','capacity',100::numeric,40,2),
  ('1 Litre','capacity',150::numeric,20,3)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug = 'stainless-steel-photo-bottle'
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('Silver','colour',0::numeric,30,1),
  ('Matte Black','colour',50::numeric,30,2)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug = 'insulated-traveller-flask'
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO product_variants (product_id, name, option_type, price_delta, stock, sort_order)
SELECT p.id, v.name, v.option_type, v.price_delta, v.stock, v.sort_order
FROM products p,
(VALUES
  ('8 x 8 inch','size',0::numeric,40,1),
  ('A4','size',150::numeric,30,2)
) AS v(name, option_type, price_delta, stock, sort_order)
WHERE p.slug = 'wooden-photo-frame'
AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.id);

INSERT INTO coupons (code, discount_type, discount_value, min_order_value, active, first_order_only) VALUES
  ('WELCOME10', 'percent', 10, 499, true, false),
  ('FIRSTGIFT100', 'fixed', 100, 999, true, true),
  ('FESTIVE15', 'percent', 15, 1499, true, false)
ON CONFLICT (code) DO NOTHING;

INSERT INTO faqs (question, answer, sort_order)
SELECT v.question, v.answer, v.sort_order
FROM (VALUES
  ('How does product customization work?', 'Open any customizable product, upload your photo or design, add names or messages, and watch the live preview update. Your design is saved with the cart item and shared with our production team when you place the order.', 1),
  ('What image files can I upload?', 'JPG, PNG, WEBP and GIF files up to 10 MB. For the sharpest prints we recommend images of at least 1000 pixels on the longer side.', 2),
  ('How long do customized orders take?', 'Customization takes 2-3 working days and shipping adds 3-5 working days depending on your PIN code. You can track every stage from your account.', 3),
  ('Do you offer Cash on Delivery?', 'Yes, Cash on Delivery is available across India for orders up to Rs 5,000. UPI, debit and credit cards are processed securely through Razorpay.', 4),
  ('Can I return a customized product?', 'Customized products can be returned only if they arrive damaged, defective or differ from the approved preview. Non-customized items can be returned within 7 days of delivery.', 5),
  ('Do you take bulk or corporate orders?', 'Yes. For bulk merchandise, corporate gifting and event orders, WhatsApp us at +91 98765 43210 or email hello@abhishreeenterprises.in for a custom quote.', 6)
) AS v(question, answer, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question = v.question);
