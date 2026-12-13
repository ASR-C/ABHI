/*
# Seed product gallery images

1. Purpose
   Attaches 2-3 stock photographs to each seeded product so the storefront
   has complete image galleries. Images attach via stable product slugs.

2. Notes
   Only runs for products that currently have zero images (idempotent).
*/

INSERT INTO product_images (product_id, url, alt_text, sort_order)
SELECT p.id, u.url, u.alt, u.ord - 1
FROM (VALUES
  ('signature-personalized-cotton-tee',
   ARRAY['https://images.pexels.com/photos/12025472/pexels-photo-12025472.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/18186105/pexels-photo-18186105.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/8532616/pexels-photo-8532616.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Simple white tee for custom printing','Folded black and white tees','Black tee on hanger']),
  ('premium-photo-print-shirt',
   ARRAY['https://images.pexels.com/photos/8532638/pexels-photo-8532638.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/8217291/pexels-photo-8217291.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Premium shirt with dramatic shadow','Model wearing plain white tee']),
  ('custom-couple-tee-set',
   ARRAY['https://images.pexels.com/photos/18186105/pexels-photo-18186105.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/12039633/pexels-photo-12039633.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Two folded tees together','Plain white tee mockup']),
  ('classic-personalized-ceramic-mug',
   ARRAY['https://images.pexels.com/photos/6800937/pexels-photo-6800937.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/6312178/pexels-photo-6312178.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/6823397/pexels-photo-6823397.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Ceramic mug on beige background','Two white mugs minimal','Hand holding plain white mug']),
  ('magic-color-changing-mug',
   ARRAY['https://images.pexels.com/photos/7192236/pexels-photo-7192236.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/6312105/pexels-photo-6312105.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Hand holding decorative mug','Ceramic mugs on tiled surface']),
  ('stainless-steel-photo-bottle',
   ARRAY['https://images.pexels.com/photos/7815021/pexels-photo-7815021.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/7879977/pexels-photo-7879977.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/7879955/pexels-photo-7879955.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Steel flask with ice cubes','Eco metal bottle with lemon','Steel bottle with straw close-up']),
  ('insulated-traveller-flask',
   ARRAY['https://images.pexels.com/photos/7814989/pexels-photo-7814989.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/25382222/pexels-photo-25382222.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Steel flask with striped shadows','White steel bottle on rocks']),
  ('wooden-photo-frame',
   ARRAY['https://images.pexels.com/photos/10252177/pexels-photo-10252177.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/7956938/pexels-photo-7956938.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/8454248/pexels-photo-8454248.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Framed portrait on shelf','Elegant empty wooden frame','Wooden frame with greenery']),
  ('personalized-photo-cushion',
   ARRAY['https://images.pexels.com/photos/5486833/pexels-photo-5486833.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/7790207/pexels-photo-7790207.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Hands presenting small gift','Shopper picking photo frame']),
  ('custom-photo-lamp',
   ARRAY['https://images.pexels.com/photos/40990286/pexels-photo-40990286.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/34473414/pexels-photo-34473414.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Glowing clay diya lamp','Oil lamps with petals']),
  ('engraved-metal-keychain',
   ARRAY['https://images.pexels.com/photos/16056760/pexels-photo-16056760.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/15862154/pexels-photo-15862154.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Silver keychain on metal','Gold fish keychain on black']),
  ('custom-name-acrylic-keychain',
   ARRAY['https://images.pexels.com/photos/35101964/pexels-photo-35101964.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/1194027/pexels-photo-1194027.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Painted wooden keychains','Colorful keychains with bokeh']),
  ('personalized-gift-hamper-box',
   ARRAY['https://images.pexels.com/photos/5872362/pexels-photo-5872362.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/29873585/pexels-photo-29873585.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/842876/pexels-photo-842876.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Black gift boxes with ribbons','Luxury wrapped gift boxes','Hands holding wrapped gift']),
  ('custom-desk-calendar',
   ARRAY['https://images.pexels.com/photos/13975260/pexels-photo-13975260.jpeg?auto=compress&cs=tinysrgb&h=650&w=940','https://images.pexels.com/photos/13975271/pexels-photo-13975271.jpeg?auto=compress&cs=tinysrgb&h=650&w=940'],
   ARRAY['Wrapped gift boxes red and white','Gift boxes with red ribbons'])
) AS v(slug, urls, alts)
JOIN products p ON p.slug = v.slug
CROSS JOIN LATERAL unnest(v.urls, v.alts) WITH ORDINALITY AS u(url, alt, ord)
WHERE NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.product_id = p.id);
