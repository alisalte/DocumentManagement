/**
 * Thin API client.
 *
 * The access token is short lived and kept in memory only; the refresh token lives in
 * sessionStorage for the dev shell. Permissions returned by the API are used to hide UI that
 * would fail anyway, never to decide access: the server is the only authority.
 */
// Prefer same-origin `/api` (vite proxy or nginx). Absolute localhost breaks LAN access
// (http://192.168.x.x:5173 would call the *client's* localhost).
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
const refreshKey = 'dms.refreshToken';

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export interface CurrentUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isSystemAdmin: boolean;
  mustChangePassword: boolean;
  groupIds: string[];
  systemPermissions: string[];
}

export interface AuthTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    isSystemAdmin: boolean;
    mustChangePassword: boolean;
  };
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CategoryNode {
  id: string;
  parentId: string | null;
  name: string;
  code: string;
  description: string | null;
  depth: number;
  isActive: boolean;
  sortOrder: number;
  canView: boolean;
  canCreate: boolean;
}

export interface CategoryDocumentCount {
  categoryId: string;
  count: number;
}

export interface DocumentListItem {
  id: string;
  title: string;
  categoryId: string;
  documentTypeId: string;
  ownerId: string;
  currentVersionLabel: string | null;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  updatedAt: string;
  deletedAt: string | null;
  deleteReason: string | null;
  fiscalYear: number;
  /** Indicator (registry) number; null while the document is not registered. */
  indicatorNumber?: string | null;
}

export interface FiscalYearOption {
  year: number;
  status: 'Open' | 'Closed';
  documentCount: number;
}

export interface FiscalYearOverview {
  currentYear: number;
  years: FiscalYearOption[];
}

export interface Tag {
  id: string;
  name: string;
}

export interface DocumentDetails {
  id: string;
  title: string;
  description: string | null;
  categoryId: string;
  categoryName: string;
  documentTypeId: string;
  ownerId: string;
  currentVersionId: string | null;
  effectiveVersionId: string | null;
  currentMetadata: Metadata | null;
  currentSchemaVersionId: string | null;
  latestVersionNumber: number;
  status: string;
  tags: Tag[];
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  deletedAt: string | null;
  deleteReason: string | null;
  allowedActions: string[];
  fiscalYear: number;
  fiscalYearOpen: boolean;
  /** Text stamped across preview and print pages; null for none. */
  watermarkText: string | null;
  /** Indicator (registry) number; null while the document is not registered. Never changes once set. */
  indicatorNumber?: string | null;
  indicatorRegisteredAt?: string | null;
  /** Null when the system numbered it (import or backfill). */
  indicatorRegisteredBy?: string | null;
}

export interface DocumentVersion {
  id: string;
  versionNumber: number;
  revisionNumber: number;
  label: string;
  storageObjectId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  changeKind: string;
  changeDescription: string | null;
  approvalStatus: string;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
  isCurrent: boolean;
  isEffective: boolean;
  scanStatus: string;
  schemaVersionId: string;
  metadata: Metadata | null;
}

export interface DocumentType {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  latestPublishedVersionId: string | null;
  settings?: DocumentTypeSettings;
}

export type FieldType =
  | 'Text' | 'LongText' | 'Integer' | 'Decimal' | 'Boolean' | 'Date' | 'DateTime' | 'Select' | 'MultiSelect'
  | 'User' | 'Group' | 'DocumentReference' | 'Url' | 'Email' | 'Phone';

export interface LocalizedText {
  fa: string;
  en?: string | null;
}

export interface FieldValidation {
  minLength?: number | null;
  maxLength?: number | null;
  min?: number | null;
  max?: number | null;
  pattern?: string | null;
  patternMessage?: LocalizedText | null;
  minDate?: string | null;
  maxDate?: string | null;
  scale?: number | null;
  maxItems?: number | null;
}

export interface FieldOption {
  value: string;
  label: LocalizedText;
  displayOrder: number;
  isActive: boolean;
}

export interface FieldSchema {
  code: string;
  label: LocalizedText;
  type: FieldType;
  isRequired: boolean;
  isSearchable: boolean;
  isSortable: boolean;
  showInList: boolean;
  isApprovalRelevant: boolean;
  defaultValue?: unknown;
  validation: FieldValidation;
  options: FieldOption[];
  helpText?: LocalizedText | null;
  displayOrder: number;
  isActive: boolean;
}

export type RuleKind = 'Show' | 'Require' | 'Validate';

export interface FieldRuleSchema {
  kind: RuleKind;
  condition?: unknown;
  targets: string[];
  assertion?: unknown;
  message?: LocalizedText | null;
  displayOrder: number;
}

export interface DocumentTypeSchema {
  documentTypeId: string;
  versionId: string;
  versionNumber: number;
  isPublished: boolean;
  fields: FieldSchema[];
  rules: FieldRuleSchema[];
}

export type MetadataEditPolicy = 'NewRevision' | 'InPlace';

export type WorkflowMode = 'None' | 'Manual' | 'AutoOnVersion';

export interface DocumentTypeSettings {
  workflowId: string | null;
  workflowMode: WorkflowMode;
  allowedExtensions: string[];
  maxUploadBytes: number | null;
  metadataEditPolicy: MetadataEditPolicy;
  allowExternalSharing: boolean;
  /** Days soft-deleted docs must wait before purge; null = no wait. */
  retentionDaysAfterDelete?: number | null;
  /** Type may use legal hold once per-document APIs land. */
  supportsLegalHold?: boolean;
  /** This type's indicator number pattern, e.g. {TYPE}-{YEAR}-{SEQ:5}; null uses the default pattern. */
  indicatorPattern?: string | null;
}

export interface IndicatorSettings {
  defaultPattern: string;
  updatedAt: string | null;
}

export interface IndicatorPatternPreview {
  pattern: string;
  sample: string;
}

export interface DocumentTypeAdmin {
  type: DocumentType & { settings: DocumentTypeSettings };
  versions: { id: string; versionNumber: number; status: string; publishedAt: string | null; fieldCount: number }[];
  draft: DocumentTypeSchema | null;
}

export type Metadata = Record<string, unknown>;

export interface MetadataUpdate {
  documentId: string;
  versionId: string;
  label: string;
  outcome: 'revision' | 'in_place' | 'unchanged';
}

export type WorkflowAction = 'Approve' | 'Reject' | 'Return' | 'RequestChanges' | 'Forward';
export type AssigneeType = 'User' | 'Group' | 'Role' | 'DocumentOwner' | 'Creator' | 'Manager' | 'DynamicUserField';

export interface WorkflowTask {
  id: string;
  instanceId: string;
  documentId: string;
  documentTitle: string;
  versionId: string;
  versionLabel: string;
  stepCode: string;
  stepName: string;
  status: 'Pending' | 'Completed' | 'Cancelled';
  assignedUserId: string | null;
  assignedGroupId: string | null;
  assignedRoleId: string | null;
  createdAt: string;
  dueAt: string | null;
  completedAt: string | null;
  completedBy: string | null;
  action: WorkflowAction | null;
  comment: string | null;
  forwardedFromTaskId: string | null;
  allowedActions: WorkflowAction[];
  canAct: boolean;
  isOverdue: boolean;
}

export interface WorkflowInstance {
  id: string;
  versionId: string;
  versionLabel: string;
  workflowVersionId: string;
  status: 'Running' | 'Approved' | 'Rejected' | 'ChangesRequested' | 'Cancelled';
  currentSequence: number;
  startedBy: string;
  startedAt: string;
  completedAt: string | null;
  cancelReason: string | null;
  attentionReason: string | null;
  skippedSteps: string[];
  tasks: WorkflowTask[];
  canCancel: boolean;
}

export interface StepAction {
  action: WorkflowAction;
  commentRequired: boolean;
  targetStepCode: string | null;
}

export interface WorkflowStep {
  code: string;
  name: string;
  sequence: number;
  assigneeType: AssigneeType;
  assigneeId: string | null;
  assigneeFieldCode: string | null;
  completionRule: 'Any' | 'All';
  isRequired: boolean;
  slaHours: number | null;
  allowSelfApproval: boolean;
  condition?: unknown;
  actions: StepAction[];
}

export interface WorkflowDefinition {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  latestPublishedVersionId: string | null;
}

export interface WorkflowAdmin {
  workflow: WorkflowDefinition;
  versions: { id: string; versionNumber: number; status: string; publishedAt: string | null; stepCount: number }[];
  draft: WorkflowStep[] | null;
}

export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  isActive: boolean;
  isSystemAdmin: boolean;
  createdAt: string;
  mustChangePassword: boolean;
  managerId: string | null;
  lastLoginAt: string | null;
}

export interface AdminGroup {
  id: string;
  code: string;
  name: string;
  kind: string;
  isActive: boolean;
}

export interface AdminUserDetails {
  user: AdminUser;
  managerName: string | null;
  groups: AdminGroup[];
}

export interface Member {
  id: string;
  username: string;
  displayName: string;
  isActive: boolean;
}

export interface AdminRole {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface PermissionDefinition {
  code: string;
  scope: 'System' | 'Resource' | 'Both';
  requiresView: boolean;
  description: string;
}

export type AclResourceType = 'Category' | 'Document';
export type SubjectType = 'User' | 'Group' | 'Role';

export interface AclEntry {
  id: string;
  resourceType: AclResourceType;
  resourceId: string;
  subjectType: SubjectType;
  subjectId: string;
  subjectName: string | null;
  permissionCode: string;
  effect: 'Allow' | 'Deny';
  inherit: boolean;
  reason: string | null;
  createdAt: string;
  isInherited: boolean;
}

export interface EffectivePermission {
  permissionCode: string;
  allowed: boolean;
  reason: string;
  explanation: string;
  source: {
    resourceType: AclResourceType;
    resourceId: string;
    subjectType: SubjectType;
    subjectId: string;
    subjectName: string | null;
    effect: 'Allow' | 'Deny';
  } | null;
}

export interface DirectoryEntry {
  id: string;
  displayName?: string;
  name?: string;
  username?: string;
  code?: string;
}

export interface UploadResult {
  uploadId: string;
  fileName: string;
  mimeType: string;
  size: number;
  sha256: string;
  duplicates: { documentId: string; title: string }[];
}

export interface CreatedVersion {
  documentId: string;
  versionId: string;
  label: string;
}

export interface SearchHit {
  documentId: string;
  versionId: string;
  label: string;
  title: string;
  fileName: string | null;
  mimeType: string | null;
  categoryId: string | null;
  documentTypeId: string | null;
  isCurrent: boolean;
  isEffective: boolean;
  approvalStatus: string | null;
  updatedAt: string | null;
  /** Engine fragments: HTML-escaped text with <mark> around the matches. */
  highlights: string[];
  /** How many times the query occurs in this file's text. Null when there was no query. */
  matchCount: number | null;
  indicatorNumber?: string | null;
}

export interface FacetBucket {
  key: string;
  count: number;
}

export interface SearchResult {
  hits: SearchHit[];
  total: number;
  page: number;
  pageSize: number;
  facets: Record<string, FacetBucket[]>;
  /** The search engine is unavailable; only titles were searched. */
  degraded: boolean;
}

export interface SearchParams {
  q?: string;
  categoryId?: string | null;
  documentTypeId?: string | null;
  mimeType?: string | null;
  tag?: string | null;
  allVersions?: boolean;
  /** Match a fragment inside the file text, including OCR. */
  inFile?: boolean;
  /** Limit to one Jalali fiscal year; omitted searches every year. */
  fiscalYear?: number | null;
  page?: number;
  pageSize?: number;
}

/** A typed condition on one metadata field, within one document type. */
export interface MetadataCondition {
  field: string;
  op: 'eq' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains';
  value: unknown;
}

export type RenditionStatus = 'Pending' | 'Ready' | 'Failed' | 'NotSupported';

export interface PreviewInfo {
  versionId: string;
  label: string;
  status: RenditionStatus;
  pageCount: number;
  error: string | null;
  canPrint: boolean;
  canDownload: boolean;
}

export interface MalwareScanState {
  scannerConfigured: boolean;
  enabled: boolean;
  waitingFiles: number;
}

export interface SearchStatus {
  engineEnabled: boolean;
  extractorEnabled: boolean;
  index: string | null;
  /** -1 when the engine did not answer. */
  indexedVersions: number;
  extractions: Record<string, number>;
  /** OpenSearch | Disabled | Unreachable */
  engineMode?: string;
  /** Tika | LocalTesseract | Disabled | Enabled */
  extractorMode?: string;
  ocr?: OcrTotals | null;
}

export interface OcrTotals {
  ocrFiles: number;
  textLayerFiles: number;
  emptyFiles: number;
  ocrCharacters: number;
  textCharacters: number;
}

export interface ExtractionActivity {
  storageObjectId: string;
  documentId: string | null;
  title: string | null;
  fileName: string | null;
  status: string;
  method: string;
  charCount: number;
  engine: string | null;
  error: string | null;
  attempts: number;
  completedAt: string | null;
  /** The text was corrected by hand, so OCR is never run on it again. */
  edited: boolean;
}

/** The text read from one file. Needs VIEW on a document that uses it (decision D5); editing needs EDIT. */
export interface ExtractedText {
  storageObjectId: string;
  documentId: string;
  title: string;
  fileName: string | null;
  status: string;
  method: string;
  charCount: number;
  engine: string | null;
  text: string;
  canEdit: boolean;
  editedBy: string | null;
  editedAt: string | null;
}

export type SharePermission = 'View' | 'Download' | 'Print';
export type ShareState = 'Active' | 'Expired' | 'Revoked' | 'UsedUp';

export interface Person {
  id: string;
  displayName: string;
}

export interface Share {
  id: string;
  versionId: string;
  versionLabel: string;
  sharedWith: Person;
  sharedBy: Person;
  permissions: SharePermission[];
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  message: string | null;
  state: ShareState;
}

/** A link as its creator sees it later: only the first characters of the token, never the token. */
export interface ShareLink {
  id: string;
  versionId: string;
  versionLabel: string;
  tokenPrefix: string;
  label: string | null;
  createdBy: Person;
  permissions: SharePermission[];
  requiresPassword: boolean;
  createdAt: string;
  expiresAt: string;
  maxAccessCount: number | null;
  accessCount: number;
  lastAccessedAt: string | null;
  lockedUntil: string | null;
  revokedAt: string | null;
  state: ShareState;
}

export interface DocumentShares {
  shares: Share[];
  links: ShareLink[];
  canShare: boolean;
  canShareExternal: boolean;
  canManageAll: boolean;
}

export interface ReceivedShare {
  id: string;
  documentId: string;
  documentTitle: string;
  versionId: string;
  versionLabel: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  sharedBy: Person;
  permissions: SharePermission[];
  createdAt: string;
  expiresAt: string | null;
  message: string | null;
}

/** The token is in this response once; the server keeps only its digest. */
export interface CreatedShareLink {
  id: string;
  token: string;
  tokenPrefix: string;
  expiresAt: string;
}

/** One version with just enough of its document: what a share recipient sees. */
export interface VersionDetails {
  documentId: string;
  title: string;
  description: string | null;
  documentTypeId: string;
  version: DocumentVersion;
  allowedActions: string[];
}

export interface PublicLinkInfo {
  requiresPassword: boolean;
  lockedUntil: string | null;
}

export interface OpenedLink {
  sessionToken: string;
  sessionExpiresAt: string;
  title: string;
  versionLabel: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  canDownload: boolean;
  canPrint: boolean;
  previewStatus: RenditionStatus;
  pageCount: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
    /** Per-field messages, keyed by field code or path (e.g. "fields[2].code"). */
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
  }
}

async function toError(response: Response): Promise<ApiError> {
  const problem = await response.json().catch(() => ({}));
  return new ApiError(
    response.status,
    problem.code,
    problem.detail ?? problem.title ?? response.statusText,
    problem.errors ?? {},
  );
}

/** Exchanges the stored refresh token once, even when several requests hit a 401 together. */
async function refreshSession(): Promise<boolean> {
  const refreshToken = sessionStorage.getItem(refreshKey);
  if (!refreshToken) {
    return false;
  }

  refreshing ??= (async () => {
    try {
      const response = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) {
        sessionStorage.removeItem(refreshKey);
        accessToken = null;
        return false;
      }

      const tokens = (await response.json()) as AuthTokens;
      accessToken = tokens.accessToken;
      sessionStorage.setItem(refreshKey, tokens.refreshToken);
      return true;
    } finally {
      refreshing = null;
    }
  })();

  return refreshing;
}

export type NotificationType = 'TASK_ASSIGNED' | 'TASK_OVERDUE' | 'WORKFLOW_FINISHED' | 'DOCUMENT_SHARED';

/** Display-only facts captured when the event happened; following it goes through the usual checks. */
export interface NotificationPayload {
  documentTitle?: string;
  versionLabel?: string;
  taskId?: string;
  step?: string;
  stepName?: string | null;
  dueAt?: string | null;
  outcome?: 'Approved' | 'Rejected' | 'ChangesRequested' | 'Cancelled';
  comment?: string | null;
  shareId?: string;
  permissions?: SharePermission[];
  message?: string | null;
}

export interface AppNotification {
  id: string;
  type: NotificationType | string;
  actorId: string | null;
  actorName: string | null;
  documentId: string | null;
  versionId: string | null;
  payload: NotificationPayload;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPage {
  items: AppNotification[];
  unreadCount: number;
  /** Pass back as cursor for the next page; null on the last one. */
  nextCursor: string | null;
}

export interface AuditEntry {
  id: string;
  occurredAt: string;
  action: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILED';
  actorType: 'USER' | 'SHARELINK' | 'SYSTEM' | 'ANONYMOUS';
  userId: string | null;
  userName: string | null;
  shareLinkId: string | null;
  entityType: string | null;
  entityId: string | null;
  documentId: string | null;
  versionId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  correlationId: string | null;
  /** JSON text. */
  metadata: string;
  /** Display names for the ids this row mentions (document, entity, version, metadata), by id. */
  names?: Record<string, string> | null;
}

export interface AuditFilter {
  from?: string | null;
  to?: string | null;
  action?: string | null;
  outcome?: string | null;
  actorType?: string | null;
  userId?: string | null;
  documentId?: string | null;
  entityId?: string | null;
  /** Leave out machinery: session refreshes, seal checks, per-item import rows. */
  hideRoutine?: boolean;
}

export interface PendingDisposalItem {
  recordId: string;
  documentId: string;
  title: string;
  status: string;
  retentionExpiresAt: string | null;
  retentionPolicyId: string | null;
  retentionPolicyVersion: number | null;
  onLegalHold: boolean;
  activeDispositionId: string | null;
  activeDispositionStatus: string | null;
  finalVersionId: string;
  finalVersionLabel: string;
}

export interface Disposition {
  id: string;
  recordId: string;
  documentId: string;
  status: string;
  requestReason: string | null;
  requestedBy: string;
  requestedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  decisionReason: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  destroyedBy: string | null;
  destroyedAt: string | null;
}

export interface DestructionCertificate {
  id: string;
  certificateNumber: string;
  dispositionId: string;
  recordId: string;
  documentId: string;
  finalVersionId: string;
  finalVersionLabel: string;
  recordTitle: string;
  contentSha256: string;
  retentionPolicyId: string | null;
  retentionPolicyVersion: number | null;
  retentionExpiresAt: string | null;
  legalHoldCheckedAt: string;
  approvedBy: string;
  approvedAt: string;
  destroyedBy: string;
  destroyedAt: string;
  reason: string | null;
  certificateHash: string;
  createdAt: string;
}

export interface ImportJob {
  id: string;
  sourceSystem: string;
  name: string;
  status: string;
  failurePolicy: string;
  createMissingCategories: boolean;
  dryRunOnly: boolean;
  totalItems: number;
  processedItems: number;
  succeededItems: number;
  failedItems: number;
  skippedItems: number;
  invalidItems: number;
  bytesProcessed: number;
  bytesTotal: number;
  lastError: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  /** Items checked so far by the current or last validation. */
  validatedItems: number;
}

export interface ImportItem {
  id: string;
  importJobId: string;
  sourceId: string;
  sourcePath: string;
  title: string | null;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  expectedSha256: string | null;
  actualSha256: string | null;
  expectedSize: number | null;
  actualSize: number | null;
  targetDocumentId: string | null;
  targetRecordId: string | null;
  targetVersionId: string | null;
  retryCount: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ImportValidationReport {
  jobId: string;
  status: string;
  total: number;
  valid: number;
  invalid: number;
  warnings: number;
  issues: { severity: string; code: string; message: string; sourceId: string | null; path: string | null }[];
}

export interface ImportReport {
  importId: string;
  sourceSystem: string;
  name: string;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  invalid: number;
  bytesProcessed: number;
  bytesTotal: number;
  errors: ImportItem[];
}

export interface LegacySqlConnection {
  server: string;
  database: string;
  user: string | null;
  password: string | null;
  encrypt: boolean;
  trustServerCertificate: boolean;
  name?: string | null;
}

export interface LegacyArchiveProbe {
  serverVersion: string;
  files: number;
  bytes: number;
  tables: { table: string; exists: boolean; rows: number; files: number; bytes: number }[];
}

export interface LegacyExtraction {
  id: string;
  name: string;
  server: string;
  database: string;
  sqlUser: string | null;
  status: 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';
  interrupted: boolean;
  canResume: boolean;
  cancelRequested: boolean;
  filesTotal: number;
  filesDone: number;
  filesReused: number;
  filesEmpty: number;
  bytesTotal: number;
  bytesDone: number;
  warnings: string | null;
  lastError: string | null;
  importJobId: string | null;
  stagingFolder: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface LegacyBackfillStatus {
  phase: string;
  dryRun: boolean;
  target: string;
  startedAt: string;
  finishedAt: string | null;
  catalogSanads: number;
  catalogCases: number;
  indexRows: number;
  matchedDocuments: number;
  matchedSanads: number;
  missingDocuments: number;
  sanadsTotal: number;
  sanadsProcessed: number;
  metadataDone: number;
  categoryMoves: number;
  skipped: number;
  failed: number;
  typesExtended: number;
  fieldsAdded: number;
  fieldsWouldAdd: number;
  foldersCreated: number;
  foldersMoved: number;
  emptyOldFolders: number;
  cancelRequested: boolean;
  error: string | null;
  failures: string[];
  sampleFolders: string[];
  emptyOldFolderNames: string[];
}

export interface SealStatus {
  sealCount: number;
  firstSealedFrom: string | null;
  sealedUntil: string | null;
  algorithm: string | null;
  keyed: boolean;
  keyId: string | null;
  lastVerifiedAt: string | null;
  lastVerificationIntact: boolean | null;
}

export interface SealProblem {
  sequence: number | null;
  periodStart: string;
  periodEnd: string;
  kind: 'RowsChanged' | 'ChainBroken' | 'SealInvalid' | 'UnknownKey' | 'RowsBeforeFirstSeal';
  detail: string;
}

export interface SealVerification {
  intact: boolean;
  sealsChecked: number;
  rowsChecked: number;
  from: string | null;
  to: string | null;
  problems: SealProblem[];
}

async function send(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  if (response.status === 401 && retry && (await refreshSession())) {
    return send(path, init, false);
  }

  return response;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await send(path, init);
  if (!response.ok) {
    throw await toError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }

  const text = search.toString();
  return text ? `?${text}` : '';
}

/** Pulls the file name out of Content-Disposition, preferring the RFC 5987 UTF-8 form. */
function fileNameFrom(header: string | null, fallback: string): string {
  if (!header) {
    return fallback;
  }

  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    return decodeURIComponent(star[1]);
  }

  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : fallback;
}

/** Downloads a response as a file, keeping the server's file name. */
async function saveResponse(response: Response, fallbackName: string): Promise<void> {
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileNameFrom(response.headers.get('Content-Disposition'), fallbackName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Calls for external links. Anonymous on purpose: a signed-in colleague opening a link must not
 * turn it into a request carrying their own token. The link session goes in a header, never in
 * the URL, so it stays out of logs and history.
 */
async function sendPublic(token: string, path: string, init: RequestInit = {}, session?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (session) {
    headers.set('X-Share-Session', session);
  }

  return fetch(`${baseUrl}/api/v1/public/links/${encodeURIComponent(token)}${path}`, {
    ...init,
    headers,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
}

async function publicRequest<T>(token: string, path: string, init: RequestInit = {}, session?: string): Promise<T> {
  const response = await sendPublic(token, path, init, session);
  if (!response.ok) {
    throw await toError(response);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  async login(username: string, password: string): Promise<AuthTokens> {
    const tokens = await request<AuthTokens>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });

    accessToken = tokens.accessToken;
    sessionStorage.setItem(refreshKey, tokens.refreshToken);
    return tokens;
  },

  /** After a page reload the access token is gone; the refresh token brings the session back. */
  restoreSession: () => refreshSession(),

  me: () => request<CurrentUser>('/api/v1/auth/me'),

  async logout(): Promise<void> {
    const refreshToken = sessionStorage.getItem(refreshKey);
    if (refreshToken) {
      await request<void>('/api/v1/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }

    accessToken = null;
    sessionStorage.removeItem(refreshKey);
  },

  categories: () => request<CategoryNode[]>('/api/v1/categories'),

  documentTypes: () => request<DocumentType[]>('/api/v1/document-types'),

  documents: (params: {
    categoryId?: string | null;
    includeSubcategories?: boolean;
    search?: string;
    page?: number;
    pageSize?: number;
    fiscalYear?: number;
    indicatorNumber?: string;
  }) => request<Paged<DocumentListItem>>(`/api/v1/documents${query(params)}`),

  /** Documents filed directly in each category. Folder cards add descendant folders themselves. */
  documentCounts: (fiscalYear?: number) =>
    request<CategoryDocumentCount[]>(`/api/v1/documents/counts${query({ fiscalYear })}`),

  /** Current Jalali year plus every year the caller can still open. Closed years are report-only. */
  fiscalYears: () => request<FiscalYearOverview>('/api/v1/fiscal-years'),

  document: (id: string) => request<DocumentDetails>(`/api/v1/documents/${id}`),

  versions: (id: string) => request<DocumentVersion[]>(`/api/v1/documents/${id}/versions`),

  /** One version on its own; enough for someone who may see only that version (a share). */
  version: (documentId: string, versionId: string) =>
    request<VersionDetails>(`/api/v1/documents/${documentId}/versions/${versionId}`),

  recycleBin: (page = 1) => request<Paged<DocumentListItem>>(`/api/v1/recycle-bin${query({ page })}`),

  tags: (search: string) => request<Tag[]>(`/api/v1/tags${query({ search })}`),

  /** Live original-file bytes versus the configured plan quota, plus the hosting drive's real size and free space. */
  storageUsage: () =>
    request<{ usedBytes: number; quotaBytes: number; totalBytes?: number; freeBytes?: number }>(
      '/api/v1/storage/usage',
    ),

  /**
   * Streams the file with XMLHttpRequest rather than fetch, because only XHR reports upload
   * progress, and on a phone a large upload without a progress bar looks like a hang.
   */
  upload(file: File, onProgress?: (fraction: number) => void): Promise<UploadResult> {
    const attempt = () =>
      new Promise<UploadResult>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${baseUrl}/api/v1/uploads`);
        if (accessToken) {
          xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
        }

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            onProgress?.(event.loaded / event.total);
          }
        };

        xhr.onload = () => {
          const body = xhr.responseText ? JSON.parse(xhr.responseText) : {};
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(body as UploadResult);
          } else {
            reject(new ApiError(xhr.status, body.code, body.detail ?? body.title ?? xhr.statusText, body.errors ?? {}));
          }
        };

        xhr.onerror = () => reject(new ApiError(0, 'network', 'network'));

        const form = new FormData();
        form.append('file', file, file.name);
        xhr.send(form);
      });

    return attempt().catch(async (error: unknown) => {
      if (error instanceof ApiError && error.status === 401 && (await refreshSession())) {
        return attempt();
      }

      throw error;
    });
  },

  createDocument(body: {
    title: string;
    description: string | null;
    categoryId: string;
    documentTypeId: string;
    uploadId: string;
    tags: string[];
    changeDescription: string | null;
    metadata: Metadata;
  }, idempotencyKey: string): Promise<CreatedVersion> {
    return request<CreatedVersion>('/api/v1/documents', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  },

  addVersion(
    documentId: string,
    body: { uploadId: string; changeDescription: string | null; baseVersionId: string | null },
    idempotencyKey: string,
  ): Promise<CreatedVersion> {
    return request<CreatedVersion>(`/api/v1/documents/${documentId}/versions`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  },

  updateMetadata: (
    id: string,
    body: { metadata: Metadata; changeDescription: string | null; baseVersionId: string | null; upgradeSchema: boolean },
    idempotencyKey: string,
  ) =>
    request<MetadataUpdate>(`/api/v1/documents/${id}/metadata`, {
      method: 'PUT',
      body: JSON.stringify(body),
      headers: { 'Idempotency-Key': idempotencyKey },
    }),

  /** The latest published schema of a type: the form for a new document. */
  latestSchema: (documentTypeId: string) =>
    request<DocumentTypeSchema>(`/api/v1/document-types/${documentTypeId}/schema`),

  /** One schema version; published schemas never change, so callers may cache forever. */
  schema: (versionId: string) => request<DocumentTypeSchema>(`/api/v1/document-types/schemas/${versionId}`),

  users: (params: { search?: string; ids?: string[] }) =>
    request<DirectoryEntry[]>(`/api/v1/directory/users${query({ search: params.search, ids: params.ids?.join(',') })}`),

  groups: (params: { search?: string; ids?: string[] }) =>
    request<DirectoryEntry[]>(`/api/v1/directory/groups${query({ search: params.search, ids: params.ids?.join(',') })}`),

  workflow: {
    tasks: () => request<WorkflowTask[]>('/api/v1/workflow/tasks'),

    forDocument: (documentId: string) => request<WorkflowInstance[]>(`/api/v1/documents/${documentId}/workflow`),

    start: (documentId: string, versionId: string) =>
      request<{ instanceId: string }>(`/api/v1/documents/${documentId}/versions/${versionId}/workflow/start`, { method: 'POST' }),

    act: (
      taskId: string,
      action: WorkflowAction,
      body: { comment: string | null; targetStepCode?: string | null; forwardToUserId?: string | null },
    ) => {
      const route = { Approve: 'approve', Reject: 'reject', Return: 'return', RequestChanges: 'request-changes', Forward: 'forward' }[action];
      return request<void>(`/api/v1/workflow/tasks/${taskId}/${route}`, { method: 'POST', body: JSON.stringify(body) });
    },

    cancel: (instanceId: string, reason: string) =>
      request<void>(`/api/v1/workflow/instances/${instanceId}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),

    definitions: () => request<WorkflowDefinition[]>('/api/v1/workflow/definitions'),
  },

  admin: {
    roles: (userId?: string) => request<AdminRole[]>(`/api/v1/admin/roles${query({ userId })}`),
    createRole: (body: { code: string; name: string; description: string | null }) =>
      request<{ id: string }>('/api/v1/admin/roles', { method: 'POST', body: JSON.stringify(body) }),
    updateRole: (id: string, body: { name: string; description: string | null }) =>
      request<void>(`/api/v1/admin/roles/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    setRolePermissions: (id: string, permissionCodes: string[]) =>
      request<void>(`/api/v1/admin/roles/${id}/permissions`, { method: 'PUT', body: JSON.stringify({ permissionCodes }) }),
    roleUsers: (id: string) => request<Member[]>(`/api/v1/admin/roles/${id}/users`),
    assignRole: (roleId: string, userId: string) => request<void>(`/api/v1/admin/roles/${roleId}/users/${userId}`, { method: 'PUT' }),
    unassignRole: (roleId: string, userId: string) => request<void>(`/api/v1/admin/roles/${roleId}/users/${userId}`, { method: 'DELETE' }),

    users: (params: { search?: string; skip?: number; take?: number }) => request<AdminUser[]>(`/api/v1/admin/users${query(params)}`),
    user: (id: string) => request<AdminUserDetails>(`/api/v1/admin/users/${id}`),
    createUser: (body: {
      username: string;
      displayName: string;
      email: string | null;
      password: string;
      isSystemAdmin: boolean;
      mustChangePassword: boolean;
    }) => request<{ id: string }>('/api/v1/admin/users', { method: 'POST', body: JSON.stringify(body) }),
    updateUser: (id: string, body: { displayName: string; email: string | null }) =>
      request<void>(`/api/v1/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    setUserActive: (id: string, isActive: boolean) =>
      request<void>(`/api/v1/admin/users/${id}/active`, { method: 'POST', body: JSON.stringify({ isActive }) }),
    setUserAdmin: (id: string, isSystemAdmin: boolean) =>
      request<void>(`/api/v1/admin/users/${id}/admin`, { method: 'PUT', body: JSON.stringify({ isSystemAdmin }) }),
    setManager: (id: string, managerId: string | null) =>
      request<void>(`/api/v1/admin/users/${id}/manager`, { method: 'PUT', body: JSON.stringify({ managerId }) }),
    resetPassword: (id: string, newPassword: string, mustChangePassword: boolean) =>
      request<void>(`/api/v1/admin/users/${id}/password`, { method: 'POST', body: JSON.stringify({ newPassword, mustChangePassword }) }),

    groups: () => request<AdminGroup[]>('/api/v1/admin/groups'),
    createGroup: (body: { code: string; name: string }) =>
      request<{ id: string }>('/api/v1/admin/groups', { method: 'POST', body: JSON.stringify(body) }),
    updateGroup: (id: string, body: { name: string; isActive: boolean }) =>
      request<void>(`/api/v1/admin/groups/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    groupMembers: (id: string) => request<Member[]>(`/api/v1/admin/groups/${id}/members`),
    addMember: (groupId: string, userId: string) => request<void>(`/api/v1/admin/groups/${groupId}/members/${userId}`, { method: 'PUT' }),
    removeMember: (groupId: string, userId: string) =>
      request<void>(`/api/v1/admin/groups/${groupId}/members/${userId}`, { method: 'DELETE' }),

    createCategory: (body: { parentId: string | null; name: string; code: string; description: string | null }) =>
      request<{ id: string }>('/api/v1/admin/categories', { method: 'POST', body: JSON.stringify(body) }),
    updateCategory: (id: string, body: { name: string; description: string | null; isActive: boolean; sortOrder: number }) =>
      request<void>(`/api/v1/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    moveCategory: (id: string, newParentId: string | null) =>
      request<void>(`/api/v1/admin/categories/${id}/move`, { method: 'POST', body: JSON.stringify({ newParentId }) }),

    workflow: (id: string) => request<WorkflowAdmin>(`/api/v1/admin/workflows/${id}`),

    createWorkflow: (body: { code: string; name: string; description: string | null }) =>
      request<{ id: string }>('/api/v1/admin/workflows', { method: 'POST', body: JSON.stringify(body) }),

    updateWorkflow: (id: string, body: { name: string; description: string | null; isActive: boolean }) =>
      request<void>(`/api/v1/admin/workflows/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

    saveWorkflowDraft: (id: string, steps: WorkflowStep[]) =>
      request<void>(`/api/v1/admin/workflows/${id}/draft`, { method: 'PUT', body: JSON.stringify({ steps }) }),

    publishWorkflow: (id: string) =>
      request<{ versionId: string }>(`/api/v1/admin/workflows/${id}/publish`, { method: 'POST' }),

    documentTypes: () => request<DocumentType[]>('/api/v1/document-types?includeInactive=true'),

    documentType: (id: string) => request<DocumentTypeAdmin>(`/api/v1/admin/document-types/${id}`),

    createDocumentType: (body: { code: string; name: string; description: string | null }) =>
      request<{ id: string }>('/api/v1/admin/document-types', { method: 'POST', body: JSON.stringify(body) }),

    updateDocumentType: (
      id: string,
      body: { name: string; description: string | null; settings: DocumentTypeSettings; isActive: boolean },
    ) => request<void>(`/api/v1/admin/document-types/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

    saveDraft: (id: string, body: { fields: FieldSchema[]; rules: FieldRuleSchema[] }) =>
      request<void>(`/api/v1/admin/document-types/${id}/draft`, { method: 'PUT', body: JSON.stringify(body) }),

    publish: (id: string) =>
      request<{ versionId: string }>(`/api/v1/admin/document-types/${id}/publish`, { method: 'POST' }),

    indicatorSettings: () => request<IndicatorSettings>('/api/v1/admin/document-types/indicator-settings'),

    updateIndicatorSettings: (defaultPattern: string) =>
      request<void>('/api/v1/admin/document-types/indicator-settings', {
        method: 'PUT',
        body: JSON.stringify({ defaultPattern }),
      }),

    previewIndicatorPattern: (pattern: string, documentTypeId?: string) =>
      request<IndicatorPatternPreview>('/api/v1/admin/document-types/indicator-pattern/preview', {
        method: 'POST',
        body: JSON.stringify({ pattern, documentTypeId: documentTypeId ?? null }),
      }),

    /** Documents (deleted ones included) that have no indicator number yet. */
    indicatorBackfill: () => request<{ unnumbered: number }>('/api/v1/admin/indicator-numbers'),

    startIndicatorBackfill: () =>
      request<{ unnumbered: number }>('/api/v1/admin/indicator-numbers/backfill', { method: 'POST' }),
  },

  updateDocument: (id: string, body: { title: string; description: string | null; categoryId: string }) =>
    request<void>(`/api/v1/documents/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  setTags: (id: string, tags: string[]) =>
    request<void>(`/api/v1/documents/${id}/tags`, { method: 'PUT', body: JSON.stringify({ tags }) }),

  /** Registers the document in the indicator; the number can never change afterwards. */
  registerIndicator: (id: string) =>
    request<{ number: string }>(`/api/v1/documents/${id}/indicator`, { method: 'POST' }),

  setWatermark: (id: string, text: string | null) =>
    request<void>(`/api/v1/documents/${id}/watermark`, { method: 'PUT', body: JSON.stringify({ text }) }),

  deleteDocument: (id: string, reason: string) =>
    request<void>(`/api/v1/documents/${id}${query({ reason })}`, { method: 'DELETE' }),

  restoreDocument: (id: string) => request<void>(`/api/v1/documents/${id}/restore`, { method: 'POST' }),

  /**
   * Downloads through the API so the bearer token, the permission check and the audit record
   * all apply; the browser never sees a storage URL.
   */
  async download(documentId: string, versionId: string | null, fallbackName: string): Promise<void> {
    const path = versionId
      ? `/api/v1/documents/${documentId}/versions/${versionId}/content`
      : `/api/v1/documents/${documentId}/content`;

    const response = await send(path);
    if (!response.ok) {
      throw await toError(response);
    }

    await saveResponse(response, fallbackName);
  },

  search: (params: SearchParams) => request<SearchResult>(`/api/v1/search${query({ ...params })}`),

  /**
   * Search with typed conditions on individual metadata fields (POST /api/v1/search).
   * Field codes only mean something within one document type, so a type is required.
   */
  searchAdvanced: (params: SearchParams, metadata: MetadataCondition[]) =>
    request<SearchResult>('/api/v1/search', {
      method: 'POST',
      body: JSON.stringify({
        q: params.q,
        categoryId: params.categoryId ?? undefined,
        documentTypeId: params.documentTypeId ?? undefined,
        mimeType: params.mimeType ?? undefined,
        tag: params.tag ?? undefined,
        allVersions: params.allVersions ?? false,
        metadata,
        inFile: params.inFile ?? false,
        fiscalYear: params.fiscalYear ?? undefined,
        page: params.page,
        pageSize: params.pageSize,
      }),
    }),

  preview: {
    /** Opens the viewer (audited once as DOCUMENT_VIEWED); the effective version by default. */
    open: (documentId: string, versionId?: string | null) =>
      request<PreviewInfo>(`/api/v1/documents/${documentId}/preview${query({ versionId })}`, { method: 'POST' }),

    /** Records DOCUMENT_PRINTED; call before fetching print pages. */
    startPrint: (documentId: string, versionId: string) =>
      request<PreviewInfo>(`/api/v1/documents/${documentId}/versions/${versionId}/print`, { method: 'POST' }),

    /**
     * A page image as an object URL. Fetched with the bearer token, so an <img src> pointing at
     * the API would not work; the caller revokes the URL when the page leaves the screen.
     */
    async page(documentId: string, versionId: string, page: number, purpose: 'view' | 'print' = 'view'): Promise<string> {
      const segment = purpose === 'print' ? 'print' : 'pages';
      const response = await send(`/api/v1/documents/${documentId}/versions/${versionId}/${segment}/${page}`);
      if (!response.ok) {
        throw await toError(response);
      }

      return URL.createObjectURL(await response.blob());
    },

    async thumbnail(documentId: string): Promise<string | null> {
      const response = await send(`/api/v1/documents/${documentId}/thumbnail`);
      return response.ok ? URL.createObjectURL(await response.blob()) : null;
    },

    reprocess: (documentId: string, versionId: string) =>
      request<void>(`/api/v1/documents/${documentId}/versions/${versionId}/reprocess`, { method: 'POST' }),
  },

  sharing: {
    forDocument: (documentId: string) => request<DocumentShares>(`/api/v1/documents/${documentId}/shares`),

    received: () => request<ReceivedShare[]>('/api/v1/shares/received'),

    share: (
      documentId: string,
      body: { versionId: string; recipientId: string; permissions: SharePermission[]; expiresAt: string | null; message: string | null },
    ) => request<{ id: string }>(`/api/v1/documents/${documentId}/shares`, { method: 'POST', body: JSON.stringify(body) }),

    revoke: (shareId: string) => request<void>(`/api/v1/shares/${shareId}`, { method: 'DELETE' }),

    createLink: (
      documentId: string,
      body: {
        versionId: string;
        permissions: SharePermission[];
        expiresAt: string;
        maxAccessCount: number | null;
        password: string | null;
        label: string | null;
      },
    ) => request<CreatedShareLink>(`/api/v1/documents/${documentId}/links`, { method: 'POST', body: JSON.stringify(body) }),

    revokeLink: (linkId: string) => request<void>(`/api/v1/share-links/${linkId}`, { method: 'DELETE' }),
  },

  publicLink: {
    info: (token: string) => publicRequest<PublicLinkInfo>(token, ''),

    /** Spends one opening of the link. */
    open: (token: string, password: string | null) =>
      publicRequest<OpenedLink>(token, '/open', { method: 'POST', body: JSON.stringify({ password }) }),

    async page(token: string, session: string, page: number, purpose: 'view' | 'print' = 'view'): Promise<string> {
      const response = await sendPublic(token, `/${purpose === 'print' ? 'print' : 'pages'}/${page}`, {}, session);
      if (!response.ok) {
        throw await toError(response);
      }

      return URL.createObjectURL(await response.blob());
    },

    startPrint: (token: string, session: string) => publicRequest<void>(token, '/print', { method: 'POST' }, session),

    async download(token: string, session: string, fallbackName: string): Promise<void> {
      const response = await sendPublic(token, '/content', {}, session);
      if (!response.ok) {
        throw await toError(response);
      }

      await saveResponse(response, fallbackName);
    },
  },

  searchAdmin: {
    status: () => request<SearchStatus>('/api/v1/admin/search/status'),
    extractions: (params: { q?: string; status?: string; method?: string; take?: number }) =>
      request<ExtractionActivity[]>(`/api/v1/admin/search/extractions${query(params)}`),
    text: (storageObjectId: string) => request<ExtractedText>(`/api/v1/admin/search/extractions/${storageObjectId}/text`),
    saveText: (storageObjectId: string, text: string) =>
      request<ExtractedText>(`/api/v1/admin/search/extractions/${storageObjectId}/text`, {
        method: 'PUT',
        body: JSON.stringify({ text }),
      }),
    rerun: (storageObjectId: string) =>
      request<void>(`/api/v1/admin/search/extractions/${storageObjectId}/rerun`, { method: 'POST' }),
    reindex: () => request<void>('/api/v1/admin/search/reindex', { method: 'POST' }),
    retryFailed: () => request<{ queued: number }>('/api/v1/admin/search/retry-failed', { method: 'POST' }),
    malwareScan: () => request<MalwareScanState>('/api/v1/admin/search/malware-scan'),
    setMalwareScan: (enabled: boolean) =>
      request<MalwareScanState>('/api/v1/admin/search/malware-scan', {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      }),
    reprocessAll: () => request<void>('/api/v1/admin/search/reprocess-all', { method: 'POST' }),
  },

  /** Read a document's file text again (OCR); DOCUMENT_EDIT on the document. */
  rereadText: (documentId: string) =>
    request<{ queued: number }>(`/api/v1/search/documents/${documentId}/reread`, { method: 'POST' }),

  /** Access control lists: DOCUMENT_MANAGE_PERMISSION on the resource (or the audited administrator bypass). */
  acl: {
    catalog: () => request<PermissionDefinition[]>('/api/v1/permissions/catalog'),
    list: (resourceType: AclResourceType, resourceId: string, includeInherited = true) =>
      request<AclEntry[]>(`/api/v1/resources/${resourceType}/${resourceId}/permissions${query({ includeInherited })}`),
    grant: (
      resourceType: AclResourceType,
      resourceId: string,
      body: { subjectType: SubjectType; subjectId: string; permissionCode: string; effect: 'Allow' | 'Deny'; inherit: boolean; reason: string | null },
    ) => request<{ id: string }>(`/api/v1/resources/${resourceType}/${resourceId}/permissions`, { method: 'POST', body: JSON.stringify(body) }),
    revoke: (entryId: string) => request<void>(`/api/v1/permissions/${entryId}`, { method: 'DELETE' }),
    explain: (userId: string, resourceType: AclResourceType, resourceId: string) =>
      request<EffectivePermission[]>(`/api/v1/permissions/explain${query({ userId, resourceType, resourceId })}`),
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await request<void>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  notifications: {
    list: (params: { unreadOnly?: boolean; cursor?: string | null; take?: number } = {}) =>
      request<NotificationPage>(`/api/v1/notifications${query(params)}`),
    unreadCount: () => request<{ count: number }>('/api/v1/notifications/unread-count'),
    /** Without ids: every unread notification of the caller. */
    markRead: (ids?: string[]) =>
      request<{ count: number }>('/api/v1/notifications/read', { method: 'POST', body: JSON.stringify({ ids: ids ?? null }) }),
  },

  audit: {
    list: (filter: AuditFilter, skip = 0, take = 100) =>
      request<AuditEntry[]>(`/api/v1/audit${query({ ...filter, skip, take })}`),
    actions: () => request<string[]>('/api/v1/audit/actions'),
    async export(filter: AuditFilter, format: 'csv' | 'jsonl'): Promise<void> {
      const response = await send(`/api/v1/audit/export${query({ ...filter, format })}`);
      if (!response.ok) {
        throw await toError(response);
      }

      await saveResponse(response, `audit.${format}`);
    },
    sealStatus: () => request<SealStatus>('/api/v1/audit/seals/status'),
    verify: (from: string | null, to: string | null) =>
      request<SealVerification>('/api/v1/audit/seals/verify', { method: 'POST', body: JSON.stringify({ from, to }) }),
  },

  disposition: {
    pending: () => request<PendingDisposalItem[]>('/api/v1/disposition/pending'),
    get: (id: string) => request<Disposition>(`/api/v1/disposition/${id}`),
    byRecord: (recordId: string) => request<Disposition>(`/api/v1/disposition/by-record/${recordId}`),
    request: (recordId: string, reason: string | null) =>
      request<{ id: string }>(`/api/v1/records/${recordId}/disposition`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    approve: (id: string, reason: string | null) =>
      request<void>(`/api/v1/disposition/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    reject: (id: string, reason: string) =>
      request<void>(`/api/v1/disposition/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    destroy: (id: string, reason: string | null) =>
      request<{ certificateId: string }>(`/api/v1/disposition/${id}/destroy`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    certificate: (id: string) => request<DestructionCertificate>(`/api/v1/destruction-certificates/${id}`),
    certificateByRecord: (recordId: string) =>
      request<DestructionCertificate>(`/api/v1/destruction-certificates/by-record/${recordId}`),
  },

  imports: {
    list: () => request<ImportJob[]>('/api/v1/imports'),
    get: (id: string) => request<ImportJob>(`/api/v1/imports/${id}`),
    create: (body: {
      name: string;
      sourceSystem: string;
      manifestJson: string;
      filesRoot?: string | null;
      failurePolicy: string;
      createMissingCategories: boolean;
      dryRunOnly: boolean;
      mappings?: { kind: string; sourceKey: string; targetKey: string }[];
    }) => request<{ id: string }>('/api/v1/imports', { method: 'POST', body: JSON.stringify(body) }),
    validate: (id: string) => request<ImportValidationReport>(`/api/v1/imports/${id}/validate`, { method: 'POST' }),
    start: (id: string) => request<void>(`/api/v1/imports/${id}/start`, { method: 'POST' }),
    pause: (id: string) => request<void>(`/api/v1/imports/${id}/pause`, { method: 'POST' }),
    resume: (id: string) => request<void>(`/api/v1/imports/${id}/resume`, { method: 'POST' }),
    retryFailed: (id: string) => request<void>(`/api/v1/imports/${id}/retry-failed`, { method: 'POST' }),
    items: (id: string, status?: string | null, skip = 0, take = 100) =>
      request<ImportItem[]>(`/api/v1/imports/${id}/items${query({ status, skip, take })}`),
    report: (id: string) => request<ImportReport>(`/api/v1/imports/${id}/report`),
    legacySql: {
      list: () => request<LegacyExtraction[]>('/api/v1/imports/legacy-sql'),
      test: (body: LegacySqlConnection) =>
        request<LegacyArchiveProbe>('/api/v1/imports/legacy-sql/test', { method: 'POST', body: JSON.stringify(body) }),
      start: (body: LegacySqlConnection) =>
        request<{ id: string }>('/api/v1/imports/legacy-sql', { method: 'POST', body: JSON.stringify(body) }),
      resume: (
        id: string,
        body: { user: string | null; password: string | null; encrypt: boolean; trustServerCertificate: boolean },
      ) =>
        request<LegacyExtraction>(`/api/v1/imports/legacy-sql/${id}/resume`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      cancel: (id: string) => request<void>(`/api/v1/imports/legacy-sql/${id}/cancel`, { method: 'POST' }),
      backfillStatus: () =>
        request<LegacyBackfillStatus | null>('/api/v1/imports/legacy-sql/backfill'),
      backfillStart: (body: LegacySqlConnection & { dryRun: boolean }) =>
        request<LegacyBackfillStatus>('/api/v1/imports/legacy-sql/backfill', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      backfillCancel: () =>
        request<LegacyBackfillStatus>('/api/v1/imports/legacy-sql/backfill/cancel', { method: 'POST' }),
    },
  },

  isSignedIn: () => accessToken !== null,
};
