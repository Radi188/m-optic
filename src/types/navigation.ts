import type { NavigatorScreenParams } from '@react-navigation/native';
import type { Invoice } from './history';
import type { Product } from './glasses';
import type { Rating, RatingScanResponse } from './rating';

export type FrameShape =
  | 'round'
  | 'wayfarer'
  | 'browline'
  | 'aviator'
  | 'rectangle'
  | 'shield'
  | 'square'
  | 'cat-eye';

export type GlassItem = {
  empty?: any;
  id: string;
  name: string;
  brand: string;
  price: number;
  stock: number;
  status: string;
  image: string;
  frameShape: FrameShape;
  description?: string;
  /**
   * The product's own .glb (assets[type='3d_model']) for the selected
   * colourway. The viewers fall back to the bundled model when absent.
   */
  modelUrl?: string | null;
  /**
   * The real frame's front width in mm (from the product measurements), so the
   * try-on can be drawn at its true size on the face. Absent → a typical size.
   */
  frameWidthMm?: number | null;
};

/** One colourway as the full-screen image viewer needs it. */
export type ImageViewColor = {
  id: string;
  hex: string;
  label: string;
  images: string[];
};

export type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  /** Pass `{ screen: 'Glass' }` etc. to land on a specific tab. */
  Main: NavigatorScreenParams<BottomTabParamList> | undefined;
  Favorites: undefined;
  /** `slug` when opened from a store link (mopticstore.com/…/products/<slug>). */
  GlassDetail: { id: string; slug?: undefined } | { slug: string; id?: undefined };
  ProductImageView: {
    /** Gallery for the colourway open when the viewer was launched. */
    images: string[];
    initialIndex?: number;
    productName?: string;
    /** Every colourway, each with its own gallery, so the viewer can switch. */
    colors?: ImageViewColor[];
    selectedColorId?: string;
    /** The product on show, so the viewer's heart can save it. */
    product?: Product;
  };
  NotificationSetting: undefined;
  Support: undefined;
  NotificationList: undefined;
  Privacy: undefined;
  Terms: undefined;
  EditProfile: undefined;
  PointMember: undefined;
  Reward: undefined;
  PrescriptionDetail: undefined;
  /** The invoice is passed whole — History already fetched every line item. */
  InvoiceDetail: { invoice: Invoice };
  GlassesList: {
  from?: 'brand' | 'frame';
  brandId?: number | 'all';
  brandName?: string;
  frameShape?: string;
  };
  SearchScreen: undefined;
  SearchResult: {
    query: string;
  };
  /** Live AR try-on of one product (see src/features/try-on). */
  TryOn: {
    productId: string;
    /** The colourway to start on; the first one with a 3D model otherwise. */
    variationId?: string;
  };
  /** Camera scanner for the QR printed on the receipt. Signed-in only. */
  RateScan: undefined;
  /**
   * Rate one purchase. `code` is the raw QR text (or the deep link's `code`),
   * sent to the server untouched.
   */
  RateInvoice: {
    code: string;
    /** The scanner's `POST /ratings/scan` answer, so the form opens at once. */
    preloaded?: RatingScanResponse;
    /** The scanner got `already_rated`: open the read-only view. */
    alreadyRated?: { rating: Rating | null; message: string };
  };
  Scan: {
    /** Which experience to open directly — the screen has no mode picker. */
    mode?: 'face' | 'refraction';
    /** Set by the screen itself while the camera is full-screen. */
    hideTabBar?: boolean;
  };
};

export type BottomTabParamList = {
  Home: undefined;
  Glass: undefined;
 
  Store: undefined;
  History: undefined;
  Profile: undefined;
};
