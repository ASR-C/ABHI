export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
};

export type ProductVariant = {
  id: string;
  product_id: string;
  name: string;
  option_type: string;
  price_delta: number;
  stock: number;
  sort_order: number;
};

export type ProductImage = {
  id: string;
  product_id: string;
  url: string;
  alt_text: string | null;
  sort_order: number;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  specifications: string | null;
  category_id: string | null;
  base_price: number;
  mrp: number | null;
  customizable: boolean;
  featured: boolean;
  active: boolean;
  stock: number;
  rating: number | null;
  review_count: number;
  created_at: string;
  product_images?: ProductImage[];
  product_variants?: ProductVariant[];
  categories?: Pick<Category, 'id' | 'slug' | 'name'> | null;
};

export type CustomizationData = {
  imagePaths: string[];
  imageUrls: string[];
  text: string;
  font: string;
  textAlign: 'left' | 'center' | 'right';
  printSide: string;
  notes: string;
};

export type CartItem = {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  unit_price: number;
  customization: CustomizationData | null;
  product?: Product;
  variant?: ProductVariant | null;
};

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Customization in Progress'
  | 'Ready to Ship'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Refund Initiated'
  | 'Refunded';

export type OrderAddress = {
  fullName: string;
  phone: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
};

export type Order = {
  id: string;
  order_number: string;
  user_id: string | null;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  shipping_fee: number;
  tax: number;
  total: number;
  coupon_code: string | null;
  shipping_address: OrderAddress;
  payment_method: 'razorpay' | 'cod';
  payment_status: string;
  payment_reference: string | null;
  tracking_number: string | null;
  stock_released_at?: string | null;
  reservation_expires_at?: string | null;
  created_at: string;
  order_items?: OrderItem[];
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  variant_name: string | null;
  unit_price: number;
  quantity: number;
  customization: CustomizationData | null;
  customization_image_url: string | null;
};

export type Coupon = {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_order_value: number;
  active: boolean;
  expires_at?: string | null;
  max_uses?: number | null;
  used_count?: number;
  first_order_only?: boolean;
};

export type WishlistItem = {
  id: string;
  user_id: string;
  product_id: string;
  product?: Product;
};

export type Review = {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  comment: string | null;
  approved: boolean;
  created_at: string;
  author_name?: string | null;
};

export type Address = {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
};

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  is_admin: boolean;
};

export type Testimonial = {
  id: string;
  author_name: string;
  location: string | null;
  rating: number;
  content: string;
  approved: boolean;
  created_at: string;
};

export const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Customization in Progress',
  'Ready to Ship',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Refund Initiated',
  'Refunded',
];
