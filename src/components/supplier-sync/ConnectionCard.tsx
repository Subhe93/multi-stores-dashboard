'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Lock, PlugZap } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useReauth } from '@/components/security/ReauthDialog';
import {
  canVerify,
  connectionBadgeClass,
  credentialIssues,
  formatDateTime,
  type CredentialIssue,
  type SupplierConnectionView,
  type SupplierConnectorView,
} from '@/lib/supplierSync';
import { removeSupplierCredentials, saveSupplierCredentials, verifySupplierConnection } from '@/lib/supplierSync.api';
import { useSupplierError } from './useSupplierError';

interface ConnectionCardProps {
  token: string;
  connector: SupplierConnectorView;
  connection: SupplierConnectionView | null;
  /** The refreshed connection after a save, a verify or a removal. */
  onChange: (connection: SupplierConnectionView) => void;
}

/**
 * The supplier login of the store. The two fields are write-only: they are
 * never prefilled, they are cleared as soon as the save answered, and the
 * saved state shows the masked user name from the API and no password at
 * all. Saving, replacing and removing the login ask for the account password
 * first (step-up dialog); a successful save is followed by one verify call.
 */
export function ConnectionCard({ token, connector, connection, onChange }: ConnectionCardProps) {
  const t = useTranslations('supplierSync.connection');
  const ts = useTranslations('supplierSync.status');
  const tn = useTranslations('supplierSync.connectors');
  const tc = useTranslations('common');
  const locale = useLocale();
  const { describe, describeCode } = useSupplierError();
  const { request: requestReauth, dialog: reauthDialog } = useReauth();

  // The connection while a login is stored; null otherwise.
  const conn = connection?.credentials_saved ? connection : null;
  const saved = conn !== null;
  const [replacing, setReplacing] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const environment = connection?.config.environment ?? null;
  const tokenHours = conn?.verify_info?.token_ttl_s ? Math.max(1, Math.round(conn.verify_info.token_ttl_s / 3600)) : null;
  const showForm = !saved || replacing;
  const issues = credentialIssues(connector.credential_fields, { username, password });
  const has = (issue: CredentialIssue) => attempted && issues.includes(issue);

  const clearFields = () => {
    setUsername('');
    setPassword('');
    setAttempted(false);
  };

  const verify = async () => {
    if (verifying) return;
    setVerifying(true);
    setError(null);
    setSuccess(null);
    try {
      // Always 200 with the connection: a rejected login shows as
      // NEEDS_RECONNECT, an outage as an unchanged status plus an error code.
      const fresh = await verifySupplierConnection(token);
      onChange(fresh);
      if (fresh.status === 'ACTIVE' && !fresh.last_error_code) setSuccess(t('verified'));
    } catch (err) {
      setError(describe(err));
    } finally {
      setVerifying(false);
    }
  };

  const submit = () => {
    setAttempted(true);
    setError(null);
    setSuccess(null);
    if (issues.length > 0) return;
    // Errors of the save stay inside the step-up dialog, which remains open
    // to retry; the fields keep their values until the save answered.
    requestReauth(async (credentials) => {
      const fresh = await saveSupplierCredentials(token, connector.key, { username, password }, credentials);
      clearFields();
      setReplacing(false);
      onChange(fresh);
      void verify();
    }, t('reauthDescription'));
  };

  const remove = () => {
    setRemoveOpen(false);
    setError(null);
    setSuccess(null);
    requestReauth(async (credentials) => {
      const fresh = await removeSupplierCredentials(token, credentials);
      clearFields();
      setReplacing(false);
      onChange(fresh);
      setSuccess(t('removed'));
    }, t('reauthDescription'));
  };

  const fieldError = (issue: CredentialIssue) =>
    has(issue) ? <p className="text-xs text-red-600">{t(`issues.${issue}`)}</p> : null;

  return (
    <Card className="shadow-none">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="inline-flex items-center gap-2 text-sm font-semibold">
            <PlugZap className="size-4 text-muted-foreground" aria-hidden="true" />
            {t('title')}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {environment && (
              <Badge
                variant="outline"
                className={`text-[11px] font-semibold ${environment === 'development' ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-sky-200 bg-sky-50 text-sky-700'}`}
              >
                {t(`environment.${environment}`)}
              </Badge>
            )}
            <Badge variant="outline" className={`text-[11px] font-semibold ${connectionBadgeClass(conn ? conn.status : 'DISABLED')}`}>
              {ts(conn ? conn.status : 'DISABLED')}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">{t('connector')}</dt>
            <dd className="font-medium">{tn.has(connector.key) ? tn(connector.key) : connector.key}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{saved ? t('saved') : t('notConnected')}</dt>
            <dd className="font-medium">
              {conn ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-xs font-normal text-muted-foreground">{t('user')}</span>
                  <bdi dir="ltr" className="font-mono text-[13px]">{conn.username_hint ?? '•••'}</bdi>
                </span>
              ) : (
                <span className="text-muted-foreground">–</span>
              )}
            </dd>
          </div>
          {conn && (
            <>
              <div>
                <dt className="text-xs text-muted-foreground">{t('savedOn')}</dt>
                <dd>{formatDateTime(conn.credentials_set_at, locale) ?? '–'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t('lastVerified')}</dt>
                <dd>{formatDateTime(conn.last_verified_at, locale) ?? t('never')}</dd>
              </div>
              {tokenHours !== null && (
                <div>
                  <dt className="text-xs text-muted-foreground">{t('tokenLifetime')}</dt>
                  <dd>{t('tokenHours', { hours: tokenHours })}</dd>
                </div>
              )}
            </>
          )}
        </dl>

        {environment === 'development' && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('developmentNotice')}</span>
          </div>
        )}

        {conn?.last_error_code && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <div className="space-y-0.5">
              <p>{describeCode(conn.last_error_code)}</p>
              {conn.last_check_at && (
                <p className="text-[11px] opacity-80">{t('lastCheck', { date: formatDateTime(conn.last_check_at, locale) ?? '' })}</p>
              )}
            </div>
          </div>
        )}

        {showForm && (
          <form
            className="space-y-3 rounded-lg border bg-zinc-50/60 p-4"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <p className="text-xs text-muted-foreground">{t('hint')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="supplier-username" className="text-xs">{t('username')}</Label>
                <Input
                  id="supplier-username"
                  dir="ltr"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  aria-invalid={has('usernameRequired') || has('usernameTooLong')}
                  className="h-9 bg-white"
                />
                {fieldError('usernameRequired')}
                {fieldError('usernameTooLong')}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-password" className="text-xs">{t('password')}</Label>
                <Input
                  id="supplier-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={has('passwordRequired') || has('passwordTooLong')}
                  className="h-9 bg-white"
                />
                {fieldError('passwordRequired')}
                {fieldError('passwordTooLong')}
              </div>
            </div>
            <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <Lock className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
              {t('writeOnly')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm">
                <KeyRound />
                {t('save')}
              </Button>
              {replacing && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="bg-white"
                  onClick={() => {
                    clearFields();
                    setReplacing(false);
                  }}
                >
                  {tc('cancel')}
                </Button>
              )}
            </div>
          </form>
        )}

        {saved && !replacing && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void verify()} disabled={verifying || !canVerify(connection)}>
              {verifying ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
              {t('verify')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={verifying}
              onClick={() => {
                setError(null);
                setSuccess(null);
                setReplacing(true);
              }}
            >
              {t('replace')}
            </Button>
            <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" disabled={verifying} onClick={() => setRemoveOpen(true)}>
              {t('remove')}
            </Button>
          </div>
        )}

        <div aria-live="polite" className="space-y-1">
          {verifying && <p className="text-xs text-muted-foreground">{t('verifying')}</p>}
          {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
          {success && !error && <p className="text-xs font-medium text-emerald-600">{success}</p>}
        </div>
      </CardContent>

      <Dialog open={removeOpen} onOpenChange={setRemoveOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('remove')}</DialogTitle>
            <DialogDescription>{t('removeConfirm')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoveOpen(false)}>
              {tc('cancel')}
            </Button>
            <Button variant="destructive" onClick={remove}>
              {t('remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {reauthDialog}
    </Card>
  );
}
