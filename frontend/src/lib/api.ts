/**
 * Typed CampusBite API client, written by hand from docs/ARCHITECTURE.md §4.
 *
 * - Every endpoint in the contract has a function here (AI + ops included).
 * - Money stays in integer paise; format only in the UI (lib/format.ts).
 * - The session token is an opaque bearer token stored in localStorage and
 *   sent as `Authorization: Bearer <token>`.
 * - Errors from the backend use the envelope { error: { code, message } } and
 *   are thrown as ApiError.
 */

export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ?? "/api"
).replace(/\/+$/, "");

const TOKEN_KEY = "cb_token";
export const STUDENT_STORAGE_KEY = "cb_student";

// --- domain types -----------------------------------------------------------

export type Diet = "veg" | "egg" | "nonveg";
export type MealSlot = "breakfast" | "lunch" | "snack" | "dinner";
export type DropStatus = "open" | "locked" | "ready" | "collected";
export type MealInstanceStatus =
  | "scheduled"
  | "skipped"
  | "paused"
  | "delivered"
  | "missed";
export type ReviewStatus = "published" | "held_for_safety" | "rejected";
export type AiMode = "ai_assisted" | "rule_based";

export interface Campus {
  id: number;
  name: string;
  email_domain: string;
  city: string;
}

export interface Student {
  id: number;
  campus_id: number;
  name: string;
  email: string;
  diet: Diet;
  monthly_budget_paise: number;
  protein_goal_g: number | null;
  verified_at: string;
}

export interface VerifyEmailRequest {
  campus_id: number;
  email: string;
}

export interface VerifyEmailResponse {
  verified: boolean;
  email: string;
  campus_id: number;
  needs_profile: boolean;
  student_id: number | null;
  token: string | null;
  student: Student | null;
  simulated: boolean;
}

export interface StudentCreateRequest {
  campus_id: number;
  name: string;
  email: string;
  diet: Diet;
  monthly_budget_paise: number;
  protein_goal_g?: number | null;
}

export interface StudentCreatedResponse {
  student: Student;
  token: string;
  simulated: boolean;
}

export interface StudentUpdateRequest {
  name?: string;
  diet?: Diet;
  monthly_budget_paise?: number;
  protein_goal_g?: number | null;
}

export interface Rating {
  display: string;
  score: number | null;
  review_count: number;
  is_new: boolean;
}

export interface Provider {
  id: number;
  name: string;
  kind: string;
  distance_m: number;
  rating: Rating;
  price_min_paise: number;
  price_max_paise: number;
  diet_tags: Diet[];
  meal_count: number;
  image_url?: string | null;
}

export interface ProviderDetail extends Provider {
  campus_ids: number[];
  seed_note: string;
}

export interface Meal {
  id: number;
  provider_id: number;
  name: string;
  slot: MealSlot;
  diet: Diet;
  price_paise: number;
  calories: number;
  protein_g: number | null;
  carbs_g: number;
  fat_g: number;
  nutrition_source: "provider" | "estimate";
  image_url: string | null;
}

export interface FitFuelItem extends Meal {
  provider_name: string;
  estimated: boolean;
  protein_per_rupee: number | null;
}

export type FitFuelSort = "protein_per_rupee" | "price" | "protein";

export interface FitFuelParams {
  min_protein?: number;
  max_cal?: number;
  max_price?: number;
  diet?: Diet;
  sort?: FitFuelSort;
  exclude_estimates?: boolean;
  campus_id?: number;
}

export interface ProviderListParams {
  campus_id?: number;
  diet?: Diet;
  max_price?: number;
  min_protein?: number;
}

export interface RecommendationItem {
  meal: Meal;
  provider_name: string;
  score: number;
  value_score: number;
  rating_score: number;
  protein_score: number;
  budget_fit: number;
}

export interface RecommendationParams {
  campus_id: number;
  diet?: Diet;
  limit?: number;
}

export interface MealListParams {
  provider_id?: number;
  diet?: Diet;
  max_price?: number;
  min_protein?: number;
  slot?: MealSlot;
}

export interface QuoteItemIn {
  meal_id: number;
  weekdays: number[];
}

export interface QuoteRequest {
  term_days: number;
  start_date: string; // YYYY-MM-DD
  items: QuoteItemIn[];
}

export interface QuoteLine {
  meal_id: number;
  name: string;
  price_paise: number;
  occurrences: number;
  gross_paise: number;
}

export interface Quote {
  term_days: number;
  start_date: string;
  end_date: string;
  discount_bps: number;
  gross_paise: number;
  discount_paise: number;
  net_paise: number;
  lines: QuoteLine[];
}

export interface Subscription {
  id: number;
  status: string;
  term_days: number;
  discount_bps: number;
  start_date: string;
  end_date: string;
  wallet_credit_paise: number;
  gross_paise: number;
  discount_paise: number;
  net_paise: number;
}

export interface SubscriptionCreateResult extends Subscription {
  wallet_applied_paise: number;
  payable_paise: number;
}

export interface SubscriptionItem {
  id: number;
  meal_id: number;
  meal_name: string;
  slot: MealSlot;
  weekday: number;
  price_paise: number;
}

export interface MealInstance {
  id: number;
  subscription_item_id: number;
  date: string;
  slot: MealSlot;
  meal_id: number;
  meal_name: string;
  provider_name: string;
  status: MealInstanceStatus;
  skipped_at: string | null;
  credit_paise: number;
}

export interface SubscriptionMeItem extends Subscription {
  items: SubscriptionItem[];
  instances: MealInstance[];
}

export interface SubscriptionsMe {
  student_id: number;
  wallet_credit_paise: number;
  subscriptions: SubscriptionMeItem[];
}

export interface SkipResult {
  instance_id: number;
  status: MealInstanceStatus;
  credit_paise: number;
  wallet_credit_paise: number;
}

export interface SkipPreview {
  instance_id: number;
  allowed: boolean;
  reason: string;
  meal_name: string;
  meal_date: string;
  slot: MealSlot;
  provider_name: string;
  credit_paise: number;
  wallet_total_before_paise: number;
  wallet_total_after_paise: number;
}

export interface PauseRequest {
  start_date: string;
  days: number;
}

export interface PauseResult {
  subscription_id: number;
  days_requested: number;
  days_used_this_month: number;
  meals_paused: number;
  credit_paise: number;
  wallet_credit_paise: number;
}

export interface PausePreview {
  subscription_id: number;
  allowed: boolean;
  reason: string;
  start_date: string;
  end_date: string;
  days_requested: number;
  days_used_this_month: number;
  days_after_this_month: number;
  days_remaining_this_month: number;
  max_pause_days_per_month: number;
  meals_paused: number;
  credit_paise: number;
  wallet_total_before_paise: number;
  wallet_total_after_paise: number;
}

export interface Tier {
  min_participants: number;
  discount_paise: number;
}

export interface DropProgress {
  current_tier_paise: number;
  next_tier_paise: number | null;
  participants_needed: number;
}

export interface DropViewerItem {
  meal_id: number;
  meal_name: string;
  qty: number;
  price_paise: number;
}

export interface DropViewer {
  participant_id: number;
  order_id: number | null;
  joined_at: string;
  items: DropViewerItem[];
  bill: BillLine;
  order_status: string | null;
  delivered_at: string | null;
}

export interface Drop {
  id: number;
  provider_id: number;
  provider_name: string;
  host_student_id: number | null;
  host_name: string | null;
  pickup_point_id: number;
  pickup_point_name: string;
  campus_id: number;
  window_start: string;
  window_end: string;
  cutoff_at: string;
  status: DropStatus;
  participants_count: number;
  progress: DropProgress;
  tiers: Tier[];
  delivery_fee_paise: number;
  joinable: boolean;
  join_block_reason: string | null;
  join_block_message: string | null;
  shared_cart: SharedCart;
  bill: DropBill;
  viewer: DropViewer | null;
  simulated: boolean;
}

export interface DropCap {
  cap_paise: number;
  exceeded: boolean;
  over_by_paise: number;
  warning: string | null;
}

export interface SharedCartLine {
  meal_id: number;
  meal_name: string;
  qty: number;
  price_paise: number;
  subtotal_paise: number;
  diet: Diet;
}

export interface SharedCart {
  items: SharedCartLine[];
  item_count: number;
  item_total_paise: number;
  total_payable_paise: number;
  cap: DropCap;
}

export interface DropSplitLine {
  participant_id: number;
  student_id: number;
  student_name: string;
  is_host: boolean;
  items: DropViewerItem[];
  subtotal_paise: number;
  discount_paise: number;
  delivery_fee_share_paise: number;
  payable_paise: number;
}

export interface DropBill {
  participants_count: number;
  item_total_paise: number;
  discount_total_paise: number;
  delivery_fee_paise: number;
  total_payable_paise: number;
  cap: DropCap;
  lines: DropSplitLine[];
}

export interface McpTrackedOrder {
  order_id: number;
  drop_id: number | null;
  title: string;
  subtitle: string;
  eta_text: string | null;
  order_status: string;
  progress_percentage: string | null;
  pickup_window_start: string | null;
  pickup_window_end: string | null;
}

export interface DropTracking {
  drop_id: number;
  drop_status: DropStatus;
  provider_name: string;
  pickup_point_name: string;
  window_start: string;
  window_end: string;
  orders: McpTrackedOrder[];
  status_message: string | null;
  source: string;
  simulated: boolean;
  duration_ms: number;
}

export interface McpToolCall<T = Record<string, unknown>> {
  tool_name: string;
  arguments: Record<string, unknown>;
  result: T;
  source: string;
  simulated: boolean;
  duration_ms: number;
}

export interface McpActivity {
  id: number;
  tool_name: string;
  arguments: Record<string, unknown>;
  result_summary: string;
  duration_ms: number;
  source: string;
  simulated: boolean;
  created_at: string;
}

export interface McpStatus {
  mode: "stub" | "live";
  active_source: "stub" | "live";
  label: string;
  live_url: string | null;
  token_present: boolean;
  fallback_active: boolean;
  notice: string | null;
}

export interface McpAddress {
  id: number;
  address_line: string;
  phone_number: string | null;
  address_category: string;
  address_tag: string | null;
}

export interface McpAddressesResult {
  source: string;
  simulated: boolean;
  addresses: McpAddress[];
  pagination: {
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
    has_more: boolean;
  };
  resolution: {
    default_address_id: number | null;
    resolution_source: string;
    needs_user_clarification: boolean;
    candidate_address_ids: number[];
  };
}

export interface McpRestaurant {
  id: number;
  name: string;
  cuisines: string[];
  avg_rating: number | null;
  total_ratings: number;
  cost_for_two_paise: number | null;
  area_name: string | null;
  distance_km: number;
  delivery_time_minutes: number | null;
  veg: boolean;
  offer: string | null;
  image_url: string | null;
  availability_status: string;
}

export interface McpSearchResult {
  source: string;
  simulated: boolean;
  restaurants: McpRestaurant[];
  dishes: Array<{
    id: number;
    name: string;
    price_paise: number;
    is_veg: boolean;
    category: string;
    restaurant_id: number;
    restaurant_name: string;
  }>;
  next_offset: number | null;
  query: string;
  total_restaurants: number;
  has_more: boolean;
}

export interface McpMenuItem {
  id: number;
  name: string;
  description: string | null;
  price_paise: number;
  in_stock: boolean;
  is_veg: boolean;
  image_url: string | null;
}

export interface McpMenuCategory {
  title: string;
  category_id: string;
  image_url: string | null;
  total_items: number;
  has_more_items: boolean;
  items: McpMenuItem[];
}

export interface McpMenuResult {
  source: string;
  simulated: boolean;
  restaurant: {
    id: number;
    name: string;
    area_name: string | null;
    cuisines: string[];
    avg_rating: number | null;
    total_ratings: number;
    cost_for_two_paise: number | null;
    is_open: boolean;
  };
  categories: McpMenuCategory[];
  total_categories: number;
  page: number;
  page_size: number;
  has_more: boolean;
}

export interface DropListParams {
  campus_id?: number;
  status?: DropStatus;
}

export interface DropCreateRequest {
  provider_id: number;
  pickup_point_id: number;
  window_start: string;
  window_end: string;
  cutoff_at: string;
}

export interface JoinItemIn {
  meal_id: number;
  qty: number;
}

export interface DropJoinRequest {
  items: JoinItemIn[];
}

export interface BillLine {
  participant_id: number;
  subtotal_paise: number;
  discount_paise: number;
  delivery_fee_share_paise: number;
  payable_paise: number;
}

export interface DropJoinResult {
  participant_id: number;
  order_id: number;
  bill: BillLine;
  wallet_applied_paise: number;
  payable_after_wallet_paise: number;
  drop: Drop;
  simulated: boolean;
}

export interface DropJoinPreview {
  drop_id: number;
  allowed: boolean;
  reason: string;
  message: string;
  subtotal_paise: number;
  discount_paise: number;
  delivery_fee_share_paise: number;
  delivery_fee_paise: number;
  payable_paise: number;
  wallet_total_before_paise: number;
  wallet_applied_paise: number;
  payable_after_wallet_paise: number;
  wallet_total_after_paise: number;
  participants_after_join: number;
  progress_after_join: DropProgress;
  tiers: Tier[];
  simulated: boolean;
}

export interface ReviewCreateRequest {
  order_item_id: number;
  taste: number;
  portion: number;
  value: number;
  text?: string | null;
}

export interface ReviewCreated {
  review_id: number;
  status: ReviewStatus;
  published: boolean;
  needs_report: boolean;
  message: string;
}

export interface Review {
  id: number;
  meal_id: number;
  meal_name: string;
  provider_id: number;
  provider_name: string;
  student_name: string;
  taste: number;
  portion: number;
  value: number;
  overall: number;
  text: string | null;
  created_at: string;
}

export interface ReviewList {
  provider_rating: Rating | null;
  reviews: Review[];
}

export interface ReviewListParams {
  provider_id?: number;
  meal_id?: number;
}

export interface ReviewCandidate {
  order_item_id: number;
  meal_id: number;
  meal_name: string;
  provider_id: number;
  provider_name: string;
  delivered_at: string;
  order_source: string;
  eligible: boolean;
  reason: string;
  already_reviewed: boolean;
  review_status: ReviewStatus | null;
}

export interface ReviewCandidates {
  review_window_hours: number;
  candidates: ReviewCandidate[];
}

// --- AI contract types (implemented in Phase 6) -----------------------------

export type SearchFilters = {
  diet: Diet | null;
  max_price_paise: number | null;
  min_protein_g: number | null;
  max_calories: number | null;
};

export interface AiSearchRequest {
  query: string;
  campus_id?: number;
}

export interface AiSearchResult {
  mode: AiMode;
  filters: SearchFilters;
  results: FitFuelItem[];
  explanation: string | null;
  simulated: boolean;
}

export interface AiSummaryResult {
  mode: AiMode;
  provider_id: number;
  summary: string;
  review_count: number;
  simulated: boolean;
}

export interface AiExplainResult {
  mode: AiMode;
  meal_id: number;
  meal_name: string;
  reason: string;
  simulated: boolean;
}

export interface GroupFilters {
  party_size: number;
  veg_count: number;
  max_per_person_paise: number | null;
}

export interface GroupPlanRequest {
  prompt: string;
  drop_id?: number;
}

export interface GroupSuggestion {
  meal_id: number;
  meal_name: string;
  is_veg: boolean;
  quantity: number;
  unit_price_paise: number;
  subtotal_paise: number;
}

export interface GroupPlanResult {
  mode: AiMode;
  drop_id: number | null;
  filters: GroupFilters;
  feasible: boolean;
  restaurant_id: number | null;
  restaurant_name: string | null;
  suggestions: GroupSuggestion[];
  item_total_paise: number;
  discount_total_paise: number;
  delivery_fee_paise: number;
  total_payable_paise: number;
  per_person_paise: number;
  explanation: string;
  adapter_source: string;
  simulated: boolean;
}

// --- ops contract types (implemented in Phase 7) ----------------------------

export interface OpsOrdersPoint {
  date: string;
  orders: number;
  delivered: number;
  skipped: number;
  missed: number;
}

export interface OpsProviderRating {
  provider_id: number;
  provider_name: string;
  rating: number | null;
  review_count: number;
}

export type OpsPilotFormat = "decimal" | "percent" | "paise";

export interface OpsPilotMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  format: OpsPilotFormat;
  counts: Record<string, number>;
  formula: string;
  simulated: boolean;
}

export interface OpsPilot {
  simulated: boolean;
  metrics: OpsPilotMetric[];
}

export interface OpsMetrics {
  orders_per_day: OpsOrdersPoint[];
  subscription_utilization_pct: number;
  skip_rate_pct: number;
  average_rating_by_provider: OpsProviderRating[];
  drop_fill_rate_pct: number;
  held_reviews_count: number;
  totals: {
    students: number;
    providers: number;
    subscriptions: number;
    orders: number;
    meal_instances: number;
  };
  pilot: OpsPilot;
}

export interface OpsHeldReview {
  review_id: number;
  meal_id: number;
  meal_name: string;
  provider_id: number;
  provider_name: string;
  student_name: string;
  taste: number;
  portion: number;
  value: number;
  text: string | null;
  created_at: string;
  report_reason: string | null;
  reported_at: string | null;
}

// --- single-meal cart orders (ARCHITECTURE 5.6) -----------------------------

export interface OrderItemInput {
  meal_id: number;
  qty: number;
}

export interface OrderItemOut {
  order_item_id: number | null;
  meal_id: number;
  meal_name: string;
  qty: number;
  price_paise: number;
  line_total_paise: number;
}

export interface OrderPreview {
  provider_id: number;
  provider_name: string;
  items: OrderItemOut[];
  subtotal_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
  simulated: boolean;
}

export interface Order {
  id: number;
  source: string;
  status: string;
  placed_at: string;
  delivered_at: string | null;
  provider_id: number;
  provider_name: string;
  items: OrderItemOut[];
  subtotal_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
  simulated: boolean;
}

// --- auth token storage -----------------------------------------------------

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore quota / privacy-mode errors */
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

// --- transport --------------------------------------------------------------

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type QueryValue = string | number | boolean | null | undefined;

function buildQuery(params?: Record<string, QueryValue>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, QueryValue>;
  signal?: AbortSignal;
}

let refreshInFlight: Promise<boolean> | null = null;

/** Re-verify the stored college email to mint a fresh token after a stale/expired session. */
async function refreshSession(): Promise<boolean> {
  let snapshot: { campus_id: number; email: string };
  try {
    const raw = localStorage.getItem(STUDENT_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { campus_id?: unknown; email?: unknown };
    if (typeof parsed?.campus_id !== "number" || typeof parsed?.email !== "string") {
      return false;
    }
    snapshot = { campus_id: parsed.campus_id, email: parsed.email };
  } catch {
    return false;
  }
  try {
    const response = await fetch(`${API_BASE}/auth/verify-email`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(snapshot),
    });
    if (!response.ok) return false;
    const data = (await response.json()) as VerifyEmailResponse;
    if (!data.token || !data.student) return false;
    setAuthToken(data.token);
    try {
      localStorage.setItem(STUDENT_STORAGE_KEY, JSON.stringify(data.student));
    } catch {
      /* ignore quota / privacy-mode errors */
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<Student>("cb:session-refreshed", { detail: data.student }),
      );
    }
    return true;
  } catch {
    return false;
  }
}

function tryReauthenticate(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = refreshSession().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function expireLocalSession(): void {
  clearAuthToken();
  try {
    localStorage.removeItem(STUDENT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("cb:session-lost"));
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, signal } = options;
  const url = `${API_BASE}${path}${buildQuery(query)}`;
  const baseHeaders: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) baseHeaders["Content-Type"] = "application/json";

  const send = async (token: string | null): Promise<Response> => {
    const headers = { ...baseHeaders };
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError(
        0,
        "NETWORK_ERROR",
        "Could not reach CampusBite. Check that the backend is running, then try again.",
      );
    }
  };

  const parse = async (
    response: Response,
  ): Promise<{ payload: unknown; error?: ApiError }> => {
    if (response.status === 204) return { payload: undefined };

    let payload: unknown = undefined;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    }

    if (!response.ok) {
      const envelope = payload as
        | { error?: { code?: string; message?: string } }
        | undefined;
      const code = envelope?.error?.code ?? `HTTP_${response.status}`;
      const message =
        envelope?.error?.message ?? "Something went wrong. Please try again.";
      return { payload, error: new ApiError(response.status, code, message) };
    }
    return { payload };
  };

  const token = getAuthToken();
  const first = await parse(await send(token));
  if (!first.error) return first.payload as T;

  // A stale or expired token (e.g. after a database reseed) is transparently
  // refreshed once from the stored verified email instead of surfacing a 401.
  const canRecover =
    first.error.status === 401 &&
    first.error.code === "UNAUTHORIZED" &&
    token !== null &&
    path !== "/auth/verify-email";
  if (canRecover) {
    const refreshed = await tryReauthenticate();
    if (refreshed) {
      const second = await parse(await send(getAuthToken()));
      if (!second.error) return second.payload as T;
      if (second.error.status === 401 && second.error.code === "UNAUTHORIZED") {
        expireLocalSession();
      }
      throw second.error;
    }
    expireLocalSession();
  }

  throw first.error;
}

// --- endpoints (one function per contract row) ------------------------------

export const api = {
  // campuses
  getCampuses: (signal?: AbortSignal) =>
    request<Campus[]>("/campuses", { signal }),

  // auth + onboarding
  verifyEmail: (payload: VerifyEmailRequest) =>
    request<VerifyEmailResponse>("/auth/verify-email", {
      method: "POST",
      body: payload,
    }),
  createStudent: (payload: StudentCreateRequest) =>
    request<StudentCreatedResponse>("/students", {
      method: "POST",
      body: payload,
    }),
  updateStudent: (payload: StudentUpdateRequest) =>
    request<Student>("/students/me", {
      method: "PATCH",
      body: payload,
    }),

  // discovery
  getProviders: (params: ProviderListParams = {}, signal?: AbortSignal) =>
    request<Provider[]>("/providers", {
      query: { ...params },
      signal,
    }),
  getProvider: (providerId: number, signal?: AbortSignal) =>
    request<ProviderDetail>(`/providers/${providerId}`, { signal }),
  getMeals: (params: MealListParams = {}, signal?: AbortSignal) =>
    request<Meal[]>("/meals", {
      query: { ...params },
      signal,
    }),
  getRecommendations: (
    params: RecommendationParams,
    signal?: AbortSignal,
  ) =>
    request<RecommendationItem[]>("/recommendations", {
      query: { ...params },
      signal,
    }),

  // virtual mess
  quoteSubscription: (payload: QuoteRequest, signal?: AbortSignal) =>
    request<Quote>("/subscriptions/quote", {
      method: "POST",
      body: payload,
      signal,
    }),
  createSubscription: (payload: QuoteRequest) =>
    request<SubscriptionCreateResult>("/subscriptions", {
      method: "POST",
      body: payload,
    }),
  getMySubscriptions: (signal?: AbortSignal) =>
    request<SubscriptionsMe>("/subscriptions/me", { signal }),
  getSkipPreview: (instanceId: number) =>
    request<SkipPreview>(`/meal-instances/${instanceId}/skip-preview`),
  skipMealInstance: (instanceId: number) =>
    request<SkipResult>(`/meal-instances/${instanceId}/skip`, {
      method: "POST",
    }),
  getPausePreview: (subscriptionId: number, payload: PauseRequest) =>
    request<PausePreview>(`/subscriptions/${subscriptionId}/pause-preview`, {
      method: "POST",
      body: payload,
    }),
  pauseSubscription: (subscriptionId: number, payload: PauseRequest) =>
    request<PauseResult>(`/subscriptions/${subscriptionId}/pause`, {
      method: "POST",
      body: payload,
    }),

  // campus drops
  getDrops: (params: DropListParams = {}, signal?: AbortSignal) =>
    request<Drop[]>("/drops", { query: { ...params }, signal }),
  getDrop: (dropId: number, signal?: AbortSignal) =>
    request<Drop>(`/drops/${dropId}`, { signal }),
  createDrop: (payload: DropCreateRequest) =>
    request<Drop>("/drops", { method: "POST", body: payload }),
  joinPreview: (dropId: number, payload: DropJoinRequest) =>
    request<DropJoinPreview>(`/drops/${dropId}/join-preview`, {
      method: "POST",
      body: payload,
    }),
  joinDrop: (dropId: number, payload: DropJoinRequest) =>
    request<DropJoinResult>(`/drops/${dropId}/join`, {
      method: "POST",
      body: payload,
    }),
  advanceDrop: (dropId: number) =>
    request<Drop>(`/admin/drops/${dropId}/advance`, { method: "POST" }),
  advanceDropAsHost: (dropId: number) =>
    request<Drop>(`/drops/${dropId}/advance`, { method: "POST" }),
  getDropTracking: (dropId: number, signal?: AbortSignal) =>
    request<DropTracking>(`/drops/${dropId}/tracking`, { signal }),

  // Swiggy Food MCP adapter (Stub by default; live mode falls back to Stub)
  callMcpTool: <T = Record<string, unknown>>(
    toolName: string,
    args: Record<string, unknown> = {},
  ) =>
    request<McpToolCall<T>>(`/mcp/tools/${toolName}`, {
      method: "POST",
      body: args,
    }),
  getMcpActivity: (limit = 50, signal?: AbortSignal) =>
    request<McpActivity[]>("/mcp/activity", { query: { limit }, signal }),
  getMcpStatus: (signal?: AbortSignal) =>
    request<McpStatus>("/mcp/status", { signal }),

  // single-meal cart orders
  previewOrder: (items: OrderItemInput[], signal?: AbortSignal) =>
    request<OrderPreview>("/orders/preview", {
      method: "POST",
      body: { items },
      signal,
    }),
  createOrder: (items: OrderItemInput[]) =>
    request<Order>("/orders", { method: "POST", body: { items } }),
  getMyOrders: (signal?: AbortSignal) =>
    request<Order[]>("/orders/me", { signal }),
  simulateOrderDelivery: (orderId: number) =>
    request<Order>(`/orders/${orderId}/simulate-delivery`, { method: "POST" }),

  // food pulse (reviews)
  createReview: (payload: ReviewCreateRequest) =>
    request<ReviewCreated>("/reviews", { method: "POST", body: payload }),
  getReviews: (params: ReviewListParams = {}, signal?: AbortSignal) =>
    request<ReviewList>("/reviews", { query: { ...params }, signal }),
  getReviewCandidates: (signal?: AbortSignal) =>
    request<ReviewCandidates>("/reviews/candidates", { signal }),

  // fitfuel
  getFitFuel: (params: FitFuelParams = {}, signal?: AbortSignal) =>
    request<FitFuelItem[]>("/fitfuel", {
      query: {
        min_protein: params.min_protein,
        max_cal: params.max_cal,
        max_price: params.max_price,
        diet: params.diet,
        sort: params.sort,
        exclude_estimates: params.exclude_estimates,
        campus_id: params.campus_id,
      },
      signal,
    }),

  // AI (Phase 6)
  aiSearch: (payload: AiSearchRequest) =>
    request<AiSearchResult>("/ai/search", { method: "POST", body: payload }),
  aiGroupPlan: (payload: GroupPlanRequest) =>
    request<GroupPlanResult>("/ai/group-plan", {
      method: "POST",
      body: payload,
    }),
  aiSummary: (providerId: number, signal?: AbortSignal) =>
    request<AiSummaryResult>(`/ai/summary/${providerId}`, { signal }),
  aiExplain: (
    mealId: number,
    options: { campus_id?: number; diet?: Diet } = {},
    signal?: AbortSignal,
  ) =>
    request<AiExplainResult>("/ai/explain", {
      query: {
        meal_id: mealId,
        campus_id: options.campus_id,
        diet: options.diet,
      },
      signal,
    }),

  // ops (Phase 7)
  getOpsMetrics: (signal?: AbortSignal) =>
    request<OpsMetrics>("/ops/metrics", { signal }),
  getOpsModeration: (signal?: AbortSignal) =>
    request<OpsHeldReview[]>("/ops/moderation", { signal }),
};
