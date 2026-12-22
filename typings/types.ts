export type DayName =
  | "Sunday"
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday";

export type DailyTask = {
  id: string;
  done: boolean;
};

export type WeeklyTaskSchedule = {
  [day in DayName]: DailyTask[];
};

export interface ScheduledOrder {
  itemId: string;
  weekKey: string;
  day: DayName;
}

export interface WeeklyScheduleData {
  _id?: string;
  weekKey: string;
  schedule: {
    [key in DayName]: Array<{
      id: string;
      done: boolean;
      // Pinned entries are forced to stay on this day — auto-plan treats them
      // as locked capacity and won't redistribute them. Optional + defaults to
      // false so existing schedule docs stay backward-compatible.
      pinned?: boolean;
    }>;
  };
}

export type Maybe<T> = T | null | undefined;

export type Board = {
  id: string;
  name: string;
  items_page: ItemsResponse;
  settings: Settings;
  weeklySchedules: any;
};

export type Group = {
  id: string;
  title: string;
  items: Item[];
};

export type Column = {
  title: ColumnTitles;
  type: ColumnTypes;
  id: string;
  options?: columnOptions;
};

export type ItemsResponse = {
  cursor: string;
  items: Item[];
};

// REMOVED 2026-04-30: `rating?: string`, `shipping?: string`, and
// `tags.isDifficultCustomer?: boolean` used to live on this type. They were
// dropped because nothing in the live UI relied on them. Older backups may
// still carry these fields on persisted documents — they pass through the
// runtime untouched (TypeScript type erasure means the stale fields are simply
// unread), so loading legacy data does not crash. If you ever need to revive
// any of these, restore the field here and the corresponding ColumnTitles /
// fieldMap entries that used to live alongside them.
export type Item = {
  id: string;
  // Flattened fields
  customerName?: string;
  dueDate?: string;
  design?: string;
  size?: string;
  painted?: string;
  backboard?: string;
  glued?: string;
  packaging?: string;
  boxes?: string;
  notes?: string;
  labels?: string;

  createdAt: number;
  completedAt?: number;
  // Immutable promise at creation and promise frozen when moving to Done.
  // Older orders lack these fields and must be reported as historically unknown.
  originalDueDate?: string;
  dueDateAtCompletion?: string;
  promiseTrackingStartedAt?: number;
  deletedAt?: number | null;
  status: ItemStatus;
  // Work in progress is an order marker; the workflow section stays unchanged.
  isWip?: boolean;
  prevStatus?: ItemStatus | null;
  visible: boolean;
  deleted: boolean;
  index: number;
  shippingDetails?: ShippingDetails;
  etsyOrder?: EtsyOrderLink;
  // Imported orders start pending. Only explicit review/reopen actions change this.
  // Missing on manually entered orders, including ones linked to Etsy later.
  etsyImportReview?: boolean;
  tags?: {
    isVertical?: boolean;
    hasCustomerMessage?: boolean;
  };
  isScheduled?: boolean;
  // Paused due date. New / On Deck items are also parked at the bottom of On
  // Deck, never auto-scheduled, and never auto-demoted. Packaging / At The Door
  // items remain in their current workflow section. Paused items are excluded
  // from forward-looking stats.
  onHold?: boolean;
  // Calendar-day distance from today to the due date while paused. The
  // effective due date is always today + this offset, so the days remaining
  // stays constant until the pause is resumed.
  dueDatePauseOffsetDays?: number | null;
  searchText?: string;
  purchasedShipment?: PurchasedShipment;
};

export type EtsyOrderLink = { receiptId?: string; transactionId?: string; quantityIndex?: number };

export type ShippingDetails = {
  name: string;
  company: string | null;
  street1: string;
  street2: string;
  street3: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string | null;
  residential: boolean;
  addressVerified: string;
  buyer_email?: string;
};

export type ShippingAddressInput = {
  name: string;
  company?: string;
  phone?: string;
  email?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  residential?: boolean;
};

export type ShippingBoxPreset = {
  id: string;
  label?: string;
  length: number;
  width: number;
  height: number;
  weight: number;
};

export type ShippingPurchaseDefaults = {
  pickupType: string;
  packagingType: string;
  labelStockType: string;
  signatureOption: string;
};

export type ShippingSettings = {
  _id?: string;
  boxPresetsBySize: Record<ItemSizes, ShippingBoxPreset[]>;
  shipFrom: ShippingAddressInput;
  purchaseDefaults: ShippingPurchaseDefaults;
  updatedAt?: number;
};

export type FedExRateQuote = {
  /** Which FedEx account this price is for (set when several accounts are quoted). */
  accountId?: string;
  accountLabel?: string;
  serviceType: string;
  serviceName: string;
  totalNetCharge: number;
  currency: string;
  estimatedDeliveryDate?: string;
  transitTime?: string;
};

export type PurchasedShipment = {
  orderId: string;
  carrier: "FedEx";
  serviceType: string;
  serviceName: string;
  trackingNumber: string;
  labelFilename: string;
  labelUrl: string;
  totalNetCharge: number;
  currency: string;
  /** FedEx account the label was bought on (absent on labels bought before accounts were tracked). */
  accountId?: string;
  accountLabel?: string;
  packages: ShippingBoxPreset[];
  shipFrom: ShippingAddressInput;
  shipTo: ShippingAddressInput;
  purchasedAt: number;
};

export type OrderTrackingInfo = {
  orderId: string;
  trackers: Tracker[];
};

export type Tracker = {
  id: string; // Unique identifier, begins with "trk_"
  object: "Tracker"; // Object type
  mode: "test" | "production"; // API mode
  tracking_code: string; // Tracking code provided by carrier
  status: TrackerStatus; // Current status of package
  status_detail: StatusDetail; // Additional status details
  signed_by: string | null; // Name of person who signed for package
  weight: number | null; // Weight in ounces
  est_delivery_date: string | null; // Estimated delivery date
  shipment_id: string | null; // Associated EasyPost Shipment ID
  carrier: string; // Name of carrier
  tracking_details: TrackingDetail[]; // Array of tracking events
  carrier_detail: CarrierDetail | null; // Additional carrier information
  public_url: string; // Public tracking URL
  fees: Fee[]; // Array of associated fees
  created_at: string; // Creation timestamp
  updated_at: string; // Last update timestamp
};

export type TrackerStatus =
  | "unknown"
  | "pre_transit"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "available_for_pickup"
  | "return_to_sender"
  | "failure"
  | "cancelled"
  | "error";

export type StatusDetail =
  | "address_correction"
  | "arrived_at_destination"
  | "arrived_at_facility"
  | "arrived_at_pickup_location"
  | "awaiting_information"
  | "cancelled"
  | "damaged"
  | "delayed"
  | "delivery_exception"
  | "departed_facility"
  | "departed_origin_facility"
  | "expired"
  | "failure"
  | "held"
  | "in_transit"
  | "label_created"
  | "lost"
  | "missorted"
  | "out_for_delivery"
  | "received_at_destination_facility"
  | "received_at_origin_facility"
  | "refused"
  | "return"
  | "status_update"
  | "transferred_to_destination_carrier"
  | "transit_exception"
  | "unknown"
  | "weather_delay";

export type TrackingDetail = {
  object: "TrackingDetail";
  message: string; // Summary of scan event
  description: string;
  status: TrackerStatus; // Status at time of scan
  status_detail: StatusDetail; // Additional status details
  datetime: string; // Timestamp of scan
  source: string; // Source of scan information
  carrier_code: string;
  tracking_location: TrackingLocation;
};

export type TrackingLocation = {
  object: "TrackingLocation";
  city: string | null; // City where scan occurred
  state: string | null; // State where scan occurred
  country: string | null; // Country where scan occurred
  zip: string | null; // Postal code where scan occurred
};

export type CarrierDetail = {
  object: "CarrierDetail";
  service: string | null; // Service level
  container_type: string | null; // Type of shipping container
  est_delivery_date_local: string | null; // Local estimated delivery date
  est_delivery_time_local: string | null; // Local estimated delivery time
  origin_location: string | null; // Origin location string
  origin_tracking_location: TrackingLocation | null;
  destination_location: string | null; // Destination location string
  destination_tracking_location: TrackingLocation | null;
  guaranteed_delivery_date: string | null;
  alternate_identifier: string | null;
  initial_delivery_attempt: string | null;
};

export type Fee = {
  object: "Fee";
  type: string;
  amount: string;
  charged: boolean;
  refunded: boolean;
};

export type ColumnValue = ColorColumnValue | GenericColumnValue;

export type ColorColumnValue = {
  text?: ItemDesigns;
  type: ColumnTypes.Dropdown;
  columnName: ColumnTitles.Design;
  lastModifiedTimestamp?: number;
};

export type GenericColumnValue = {
  text?: string;
  type: ColumnTypes;
  columnName: ColumnTitles;
  lastModifiedTimestamp?: number;
};

export enum ItemStatus {
  Hidden = "Hidden",
  New = "New",
  OnDeck = "On Deck",
  Wip = "Wip",
  Packaging = "Packaging",
  At_The_Door = "At The Door",
  Done = "Done",
}

export enum ProgressStatus {
  Done = "Done",
  Working_On_It = "Working on it",
  Stuck = "Stuck",
  Didnt_Start = "Didn't Start",
}

// REMOVED 2026-04-30: `Rating = "Rating"` used to be in this enum, paired with
// the now-removed `Item.rating` field. `Shipping` is retained — it doubles as
// the toggle for the tracking-status column (MergedShippingCell), which is
// independent of the also-removed `Item.shipping` string field.
export enum ColumnTitles {
  Labels = "Labels",
  Customer_Name = "Customer Name",
  Design = "Design",
  Size = "Size",
  Due = "Due Date",
  Painted = "Painted",
  Backboard = "Backboard",
  Glued = "Glued",
  Packaging = "Packaging",
  Boxes = "Boxes",
  Notes = "Notes",
  Shipping = "Shipping",
}

export enum ColumnTypes {
  Dropdown = "dropdown",
  Text = "text",
  Number = "number",
  Date = "date",
  Shipping = "shipping",
}

export enum ItemDesigns {
  Coastal = "Coastal Dream",
  Striped_Coastal = "Striped Coastal Dream",
  Tidal = "Tidal",
  Oceanic_Harmony = "Oceanic Harmony",
  Striped_Oceanic_Harmony = "Striped Oceanic Harmony",
  Timberline = "Timberline",
  Striped_Timberline = "Striped Timberline",
  Amber = "Amber",
  Sapphire = "Sapphire",
  Winter = "Winter",
  Forest = "Forest",
  Autumn = "Autumn",
  Elemental = "Elemental",
  Abyss = "Abyss",
  Spectrum = "Spectrum",
  Aloe = "Aloe",
  Mirage = "Mirage",
  Amethyst = "Amethyst",
  Brisket = "Brisket",
  Nevada = "Nevada",
  Mint = "Mint",
}

export enum ItemSizes {
  Fourteen_By_Seven = "14 x 7",
  Sixteen_By_Six = "16 x 6",
  Sixteen_By_Ten = "16 x 10",
  Twenty_By_Ten = "20 x 10",
  TwentyFour_By_Ten = "24 x 10",
  Twenty_By_Twelve = "20 x 12",
  TwentyFour_By_Twelve = "24 x 12",
  TwentyEight_By_Twelve = "28 x 12",
  TwentyEight_By_Sixteen = "28 x 16",
  ThirtyTwo_By_Sixteen = "32 x 16",
  ThirtySix_By_Sixteen = "36 x 16",
  Forty_By_Sixteen = "40 x 16",
}

export type BoardConfig = {
  columns: Record<ColumnTitles, Column & { requiredForNewItem: boolean }>;
  visibleColumnOverrides: Partial<Record<ItemStatus, ColumnTitles[]>>;
};

export type PaintConfig = Record<ItemDesigns, string[]>;

export enum GroupFilters {
  Status = "Status",
  Design = "Design",
}

export type columnOptions = ProgressStatus[] | ItemDesigns[] | ItemSizes[];

export type ItemSortFuncs = Record<
  ColumnTitles,
  (items: Item[], ascending: boolean) => Item[]
>;

export type Settings = {
  isAutomatronActive?: boolean;
  automatronRules?: AutomatronRule[];
};

export type AutomatronSettings = PartialRecord<
  ColumnTitles,
  PartialRecord<ProgressStatus | ItemDesigns | ItemSizes, ItemStatus>
>;

type PartialRecord<K extends keyof any, T> = {
  [P in K]?: T;
};

export type AutomatronRule = {
  field: ColumnTitles;
  value: string;
  newStatus: string;
};

export type ColumnVisibilitySettings = {
  [K in ItemStatus]: ColumnVisibility;
};

export type ColumnVisibility = Partial<Record<ColumnTitles, boolean>>;

export type StatusColors = {
  [key: string]: string;
};

export type OrderSettings = {
  automatronRules: AutomatronRule[];
  isAutomatronActive: boolean;
  columnVisibility: ColumnVisibilitySettings;
  statusColors: StatusColors;
  showSortingIcons: boolean;
  recentEditHours?: number;
};

export type ShippingStatus =
  | "unshipped"
  | "pre_transit"
  | "in_transit"
  | "delivered";

export type BackboardRequirement = Record<ItemSizes, number>;

export interface SystemState {
  sensor1: IODevice;
  piston: IODevice;
  ejector: IODevice;
  riser: IODevice;
  lastUpdate: Date;
  isProcessing: boolean;
  lastPhotoPath: string | null;
  deviceConnected: boolean;
  isCapturingImage: boolean;
  lastEjectionResult?: {
    didEject: boolean;
    reason: string;
    details: any;
  };
}

export interface IODevice {
  active: boolean;
  pin: number;
}

export type Alert = {
  id: string;
  timestamp: Date;
  level: "warning" | "error";
  message: string;
  acknowledged: boolean;
};

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface ImageMetadata {
  type: "image";
  url?: string;
  filename?: string;
  mimeType?: string;
  timestamp: string;
  size?: number;
  captureSuccess: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: Date;
  level: "info" | "warning" | "error";
  message: string;
  source?: string;
}

export interface FileInfo {
  original_filename: string;
  stored_locations: {
    count_based: string;
    defect_types: string[];
  };
}

export interface BoundingBox {
  0: number; // x1
  1: number; // y1
  2: number; // x2
  3: number; // y2
}

export interface Prediction {
  bbox?: BoundingBox;
  class_name: string;
  confidence: number;
  detection_id: string;
  is_classification?: boolean;
}

export interface ClassificationPrediction extends Prediction {
  is_classification: true;
  class_name: "Good" | "Bad";
  bbox?: undefined;
}

export interface AnalysisResults {
  data: {
    file_info: FileInfo;
    predictions: Prediction[];
  };
  success: boolean;
  timestamp: string;
}

export type ClassName =
  | "corner"
  | "crack"
  | "damage"
  | "edge"
  | "knot"
  | "router"
  | "side"
  | "tearout";

export interface ValidationErrors {
  [key: string]: string;
}

export interface SlaveSettings {
  pushTime: number;
  riserTime: number;
  ejectionTime: number;
  sensorDelayTime: number;
  analysisMode: boolean;
  flipperDelay: number;
  flipperDuration: number;
  flipperEnabled: boolean;
  servoAnalysisAngle: number;
  servoIdleAngle: number;
  servoPassAngle: number;
  servoEjectAngle: number;
  servoEnabled: boolean;
}

export interface GlobalSettings {
  requireMultipleDefects: boolean;
  minTotalArea: number;
  maxDefectsBeforeEject: number;
  globalConfidenceThreshold: number;
  ejectionEnabled: boolean;
}

export type PerClassSettings = {
  [className in ClassName]: {
    enabled: boolean;
    minConfidence: number;
    minArea: number;
    maxCount: number;
  };
};

export type AdvancedSettings = {
  considerOverlap: boolean;
  regionOfInterest: Region;
  exclusionZones: Region[];
};

export interface EjectionSettings {
  globalSettings: GlobalSettings;
  perClassSettings: PerClassSettings;
  advancedSettings: AdvancedSettings;
}

export interface RouterSettings {
  slave: SlaveSettings;
  ejection: EjectionSettings;
}

export type PresetSettings = "High" | "Medium" | "Low";

export type MachineState = "IDLE" | "MOVING" | "HOMING" | "ERROR";

export interface Position {
  x: number;
  y: number;
}

export interface MachineStatus {
  state: MachineState;
  position: Position;
  speed: number;
  accel: number;
  error?: string;
}

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
  type: "roi" | "exclusion";
  id: string;
}

export interface AnalysisImage {
  timestamp: string;
  imageData: string; // Base64 encoded image
  path: string;
}

export interface HistoricalImage {
  id: string;
  url: string;
  metadata: ImageMetadata;
  timestamp: Date;
  analysis: any | null;
  ejectionDecision: boolean | null;
}

export interface SlaveState {
  status: string;
  router_state: string;
  push_cylinder: "ON" | "OFF";
  flipper: "ON" | "OFF";
  ejection_cylinder: "ON" | "OFF";
  sensor1: "ON" | "OFF";
  analysisMode: boolean;
}

export interface ExtendedState extends SlaveState {
  lastUpdate: Date;
  currentImageUrl: string | null;
  currentImageMetadata: ImageMetadata | null;
  currentAnalysis: AnalysisResults | null;
  isCapturing: boolean;
  isProcessing: boolean;
  isAnalyzing: boolean;
  settings: RouterSettings;
  uptime: string;
  cpuUsage: number;
  memoryUsage: number;
  temperature: number;
  ejectionDecision: boolean | null;
  currentCycleStats?: CycleStats;
  dailyStats?: DailyStats;
}

export interface CycleStats {
  cycleId: string;
  timestamp: string;
  duration: number;
  analysisTime?: number;
  captureTime?: number;
  ejectionDecision?: boolean;
  ejectionReasons?: string[];
  predictions?: PredictionStats[];
  defectsFound?: number;
  totalDefectArea?: number;
  defectStats?: DefectTypeStats;
  error?: string;
}

export interface TimeStats {
  min: number;
  max: number;
  avg: number;
  total: number;
}

export interface DailyStats {
  date: string;
  totalCycles: number;
  successfulCycles: number;
  failedCycles: number;
  analysisTime: TimeStats;
  captureTime: TimeStats;
  cycleTime: TimeStats;
  totalEjections: number;
  totalDefectsFound: number;
  defectsByType: DefectTypeStats;
  errors: Array<{
    timestamp: string;
    message: string;
  }>;
  ejectionRate: number;
  successRate: number;
  peakActivityHour: number;
  cyclesByHour: number[];
}

export interface DefectStats {
  count: number;
  totalArea: number;
  minArea: number;
  maxArea: number;
  avgArea: number;
  minConfidence: number;
  maxConfidence: number;
  avgConfidence: number;
}

export interface DefectTypeStats {
  corner?: DefectStats;
  crack?: DefectStats;
  damage?: DefectStats;
  edge?: DefectStats;
  knot?: DefectStats;
  router?: DefectStats;
  side?: DefectStats;
  tearout?: DefectStats;
}

export interface PredictionStats {
  class_name: ClassName;
  confidence: number;
  bbox: BoundingBox;
  area: number;
}

export interface SortedItems {
  [key: string]: Array<{
    day: DayName;
    item: Item;
  }>;
}

export interface PatternConfig {
  name: string;
  description?: string;
  timestamp: string;
}

export type ActivityType =
  | "update"
  | "create"
  | "delete"
  | "status_change"
  | "restore";

// First, let's define the change type to be used consistently
export type ActivityChange = {
  field: ColumnTitles | "status" | "deleted";
  oldValue?: string;
  newValue: string;
  isRestore?: boolean;
};

// Define the base activity interface first
export interface BaseActivity {
  id: string;
  itemId: string;
  timestamp: number;
  type: ActivityType;
  changes: ActivityChange[];
  metadata?: {
    customerName?: string;
    design?: string;
    size?: string;
  };
}

// Then define the full Activity interface extending BaseActivity
export interface Activity extends BaseActivity {
  _id: string;
  id: string;
}
