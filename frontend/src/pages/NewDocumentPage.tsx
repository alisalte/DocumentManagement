import { Alert, Button, Card, ProgressBar, Select, TextArea, TextField } from '../components/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import { FilePicker } from '../components/FilePicker';
import { ScanDialog } from '../components/ScanDialog';
import { DynamicForm } from '../components/metadata/DynamicForm';
import { TagInput } from '../components/TagInput';
import { api, ApiError, type CategoryNode, type Metadata, type UploadResult } from '../lib/api';
import { clientErrors, defaultsOf, toSubmission } from '../lib/metadata';
import { newIdempotencyKey } from '../lib/format';
import { formatFiscalYear, useFiscalYear } from '../lib/fiscalYear';
import { useSession } from '../session';
import { describeError, t } from '../strings';

/** Same set as scripts/grant-access.sh — enough to file and work with documents under the root. */
const filingPermissions = [
  'DOCUMENT_VIEW',
  'DOCUMENT_DOWNLOAD',
  'DOCUMENT_PRINT',
  'DOCUMENT_VIEW_DRAFT',
  'DOCUMENT_CREATE',
  'DOCUMENT_EDIT',
  'DOCUMENT_CREATE_VERSION',
  'DOCUMENT_DELETE',
  'DOCUMENT_RESTORE',
  'DOCUMENT_SHARE',
  'DOCUMENT_SHARE_EXTERNAL',
] as const;

/**
 * Two steps behind one button: the file streams to staging (with progress), then the document
 * is filed against the staged upload. A retry after a dropped connection reuses both the staged
 * upload and the Idempotency-Key. If that exact file is already a document the user can open,
 * filing stops and the existing documents are named.
 */
export function NewDocumentPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const fiscal = useFiscalYear();
  const [params] = useSearchParams();
  const incomingUpload =
    (location.state as { stagedUpload?: UploadResult } | null)?.stagedUpload ?? null;

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: api.categories,
    // ACL grants change canCreate; never keep a stale empty list after the admin editor.
    refetchOnMount: 'always',
  });
  const types = useQuery({ queryKey: ['document-types'], queryFn: api.documentTypes });

  const creatable = useMemo(
    () => (categories.data ?? []).filter((category) => category.canCreate),
    [categories.data],
  );
  const canManageAcl =
    !!user && (user.isSystemAdmin || user.systemPermissions.includes('ADMIN_MANAGE_CATEGORIES'));

  const [categoryId, setCategoryId] = useState(params.get('category') ?? '');
  const [documentTypeId, setDocumentTypeId] = useState('');
  const [title, setTitle] = useState(() =>
    incomingUpload ? incomingUpload.fileName.replace(/\.[^.]+$/, '') : '',
  );
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  // Quick upload already staged this file. Register it with that upload id instead of sending the bytes again.
  const [stagedUpload, setStagedUpload] = useState<UploadResult | null>(incomingUpload);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Upload shows a percent. Registration is the quiet stretch after the file has arrived.
  const [phase, setPhase] = useState<'uploading' | 'registering' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<UploadResult['duplicates']>(incomingUpload?.duplicates ?? []);
  const [metadata, setMetadata] = useState<Metadata>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [scanOpen, setScanOpen] = useState(false);

  /** A new file from the picker or the scan dialog replaces whatever was staged before. */
  const acceptFile = (next: File | null) => {
    setFile(next);
    setStagedUpload(null);
    setDuplicates([]);
    if (next && !title) setTitle(next.name.replace(/\.[^.]+$/, ''));
  };

  const staged = useRef<{ file: File; upload: UploadResult } | null>(null);
  const idempotencyKey = useRef(newIdempotencyKey());
  const submitting = useRef(false);

  const selectedCategory = creatable.some((category) => category.id === categoryId) ? categoryId : '';
  const selectedType = documentTypeId || types.data?.find((type) => type.code === 'GENERAL')?.id || '';

  // Prefer ?category= from the tree; otherwise keep a valid choice or fall back to the first
  // creatable folder so «سند جدید» works without opening a folder first.
  useEffect(() => {
    if (creatable.length === 0) return;
    const fromUrl = params.get('category');
    if (fromUrl && creatable.some((category) => category.id === fromUrl)) {
      setCategoryId(fromUrl);
      return;
    }
    setCategoryId((current) =>
      creatable.some((category) => category.id === current) ? current : creatable[0]!.id,
    );
  }, [creatable, params]);

  // The form is the latest published schema of the chosen type.
  const schema = useQuery({
    queryKey: ['schema-latest', selectedType],
    queryFn: () => api.latestSchema(selectedType),
    enabled: !!selectedType,
  });

  useEffect(() => {
    if (schema.data) {
      setMetadata(defaultsOf(schema.data));
      setFieldErrors({});
    }
  }, [schema.data]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const pending = stagedUpload && !file ? stagedUpload : null;
    if ((!file && !pending) || !selectedCategory || !selectedType || !schema.data) return;
    if (duplicates.length > 0) return;

    const local = clientErrors(schema.data, metadata);
    setFieldErrors(local);
    if (Object.keys(local).length > 0) return;

    submitting.current = true;
    setBusy(true);
    setPhase(pending ? 'registering' : 'uploading');
    setError(null);
    let filed = false;
    try {
      let uploadId: string;
      if (pending) {
        uploadId = pending.uploadId;
      } else {
        if (staged.current?.file !== file) {
          setPhase('uploading');
          setProgress(0);
          const upload = await api.upload(file!, setProgress);
          staged.current = { file: file!, upload };
          idempotencyKey.current = newIdempotencyKey();
          setDuplicates(upload.duplicates);
          if (upload.duplicates.length > 0) {
            setProgress(null);
            return;
          }
        }
        uploadId = staged.current!.upload.uploadId;
      }

      setPhase('registering');
      setProgress(null);
      const created = await api.createDocument(
        {
          title: title.trim(),
          description: description.trim() || null,
          categoryId: selectedCategory,
          documentTypeId: selectedType,
          uploadId,
          tags,
          changeDescription: null,
          metadata: toSubmission(schema.data, metadata),
        },
        idempotencyKey.current,
      );

      // The document already exists. Refresh the lists in the background so a large archive
      // does not keep this form open after the server has accepted the filing.
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      void queryClient.invalidateQueries({ queryKey: ['document-counts-by-category'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-recent'] });
      void queryClient.invalidateQueries({ queryKey: ['fiscal-years'] });
      filed = true;
      navigate(`/documents/${created.documentId}`, { state: { notice: t.created } });
    } catch (caught) {
      setError(describeError(caught));
      if (caught instanceof ApiError) setFieldErrors(caught.fieldErrors);
      setProgress(null);
    } finally {
      submitting.current = false;
      if (!filed) {
        setBusy(false);
        setPhase(null);
      }
    }
  }

  if (categories.isSuccess && creatable.length === 0) {
    return (
      <NoCreatableCategory
        categories={categories.data ?? []}
        canManageAcl={canManageAcl}
        userId={user?.id}
        onGranted={async () => {
          await queryClient.refetchQueries({ queryKey: ['categories'] });
        }}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-5">
      <form onSubmit={submit}>
        <Card className="space-y-4">
          <h1 className="text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">{t.newDocument}</h1>
          {fiscal.currentYear > 0 && (
            <Alert severity="info">
              این سند در سال مالی {formatFiscalYear(fiscal.currentYear)} ثبت می‌شود.
            </Alert>
          )}

          <FilePicker
            file={file}
            staged={stagedUpload && !file ? { name: stagedUpload.fileName, size: stagedUpload.size } : null}
            onChange={acceptFile}
            progress={progress}
            disabled={busy}
          />

          <div className="flex justify-center">
            <Button variant="outline" size="sm" onClick={() => setScanOpen(true)} disabled={busy}>
              اسکن از دستگاه اسکنر
            </Button>
          </div>
          <ScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onDone={acceptFile} />

          {stagedUpload && !file && duplicates.length === 0 && (
            <Alert severity="info">{t.stagedFromQuickUpload}</Alert>
          )}

          {duplicates.length > 0 && (
            <Alert severity="error">
              {t.duplicateNotice}{' '}
              {duplicates.map((duplicate, index) => (
                <span key={duplicate.documentId}>
                  {index > 0 && '، '}
                  <RouterLink to={`/documents/${duplicate.documentId}`} className="text-ink-700 hover:underline">
                    {duplicate.title}
                  </RouterLink>
                </span>
              ))}
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t.title}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={500}
              className="sm:col-span-2"
            />

            <Select
              label={t.category}
              value={selectedCategory}
              onChange={(event) => setCategoryId(event.target.value)}
              required
              helperText={selectedCategory ? undefined : t.pickCategory}
            >
              {!selectedCategory && (
                <option value="" disabled>
                  {t.pickCategory}
                </option>
              )}
              {creatable.map((category) => (
                <option
                  key={category.id}
                  value={category.id}
                  style={{ paddingInlineStart: `${16 + category.depth * 8}px` }}
                >
                  {category.name}
                </option>
              ))}
            </Select>

            <Select
              label={t.documentType}
              value={selectedType}
              onChange={(event) => setDocumentTypeId(event.target.value)}
              required
            >
              {(types.data ?? []).map((type) => (
                <option key={type.id} value={type.id} disabled={!type.latestPublishedVersionId}>
                  {type.name}
                </option>
              ))}
            </Select>

            <TextArea
              label={t.description}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={4000}
              className="sm:col-span-2"
            />
          </div>

          <TagInput value={tags} onChange={setTags} disabled={busy} />

          {schema.data && schema.data.fields.length > 0 && (
            <div className="space-y-3 pt-1">
              <h2 className="text-base font-semibold text-ink-800">{t.metadata}</h2>
              <DynamicForm
                schema={schema.data}
                value={metadata}
                onChange={setMetadata}
                errors={fieldErrors}
                disabled={busy}
              />
            </div>
          )}

          {error && <Alert severity="error">{error}</Alert>}

          {phase === 'registering' && (
            <div role="status" aria-live="polite" className="space-y-2">
              <ProgressBar />
              <p className="text-sm font-medium text-ink-800">{t.registeringDocument}</p>
              <p className="text-xs leading-5 text-paper-500">{t.registeringDocumentSlow}</p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => navigate(-1)} disabled={busy}>
              {t.cancel}
            </Button>
            <Button
              type="submit"
              loading={busy}
              disabled={busy || (!file && !stagedUpload) || !selectedCategory || !selectedType || !title.trim() || duplicates.length > 0}
            >
              {phase === 'uploading' ? t.uploading : phase === 'registering' ? t.saving : t.submit}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}

/**
 * Filing needs DOCUMENT_CREATE on a category. System administrators deliberately do not get that
 * from is_system_admin (decision D5); they grant it through the ACL — here, with one click on the
 * root, or via the category permissions editor.
 */
function NoCreatableCategory({
  categories,
  canManageAcl,
  userId,
  onGranted,
}: {
  categories: CategoryNode[];
  canManageAcl: boolean;
  userId: string | undefined;
  onGranted: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const root = categories.find((category) => category.parentId === null) ?? categories[0];

  const grantMyself = async () => {
    if (!userId || !root) return;
    setBusy(true);
    setError(null);
    try {
      const existing = await api.acl.list('Category', root.id, false);
      const mine = new Set(
        existing
          .filter((entry) => entry.subjectType === 'User' && entry.subjectId === userId)
          .map((entry) => entry.permissionCode),
      );
      for (const permission of filingPermissions) {
        if (mine.has(permission)) continue;
        await api.acl.grant('Category', root.id, {
          subjectType: 'User',
          subjectId: userId,
          permissionCode: permission,
          effect: 'Allow',
          inherit: true,
          reason: 'self-grant from new document page',
        });
      }
      setDone(true);
      await onGranted();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[640px] space-y-4 page-enter">
      <Card className="space-y-4">
        <h1 className="text-xl font-bold tracking-tight text-ink-900 sm:text-2xl">{t.newDocument}</h1>
        <Alert severity="info">
          <p className="font-medium">{t.noCreatableCategory}</p>
          <p className="mt-1 text-sm opacity-90">{t.noCreatableCategoryHelp}</p>
          {canManageAcl && <p className="mt-1 text-sm opacity-90">{t.noCreatableCategoryAdminHint}</p>}
        </Alert>
        {done && <Alert severity="success">{t.grantMyselfCreateDone}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          {canManageAcl && userId && root && !done && (
            <Button loading={busy} onClick={grantMyself}>
              {t.grantMyselfCreate}
            </Button>
          )}
          {canManageAcl && (
            <Button variant="outline" as={RouterLink} to="/settings/categories">
              {t.openCategoriesAdmin}
            </Button>
          )}
          <Button variant="ghost" as={RouterLink} to="/">
            {t.back}
          </Button>
        </div>
      </Card>
    </div>
  );
}
