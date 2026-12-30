import { type Ref, type SubmitEvent, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { ApiFailure } from '../lib/api';
import { HOME, safeReturnTo, signInAddress } from '../lib/return-to';
import { type SignedOutReason, useSignIn } from '../lib/session';
import { failureWords } from '../lib/words';
import { Button } from '../ui/button';
import { controlClasses, Field, FieldFrame } from '../ui/field';
import { Notice } from '../ui/notice';
import { usePageTitle } from '../ui/page';

export function SignIn() {
  const { user, reason } = useSignIn();
  const [query] = useSearchParams();
  const heading = usePageTitle('Sign in');
  const returnTo = safeReturnTo(query.get('returnTo'));
  if (user) return <Navigate to={returnTo} replace />;
  // Someone who signed out, perhaps in another tab, does not leave the next person at their place.
  if (reason === 'left' && query.has('returnTo')) return <Navigate to={signInAddress()} replace />;
  return (
    <div className="grid min-h-dvh max-lg:grid-rows-[auto_1fr] lg:grid-cols-[5fr_6fr]">
      <Introduction />
      <main className="flex justify-center px-4 py-8 sm:px-6 sm:py-12 lg:items-center">
        <div className="grid w-full max-w-sm content-start gap-6">
          <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight">
            Sign in
          </h1>
          <SignInForm notice={noticeOf(reason, returnTo)} />
          <p className="text-sm text-quiet">
            Forgot your password or need an account? Ask the person who looks after OTC Rescue at
            your firm.
          </p>
        </div>
      </main>
    </div>
  );
}

function Introduction() {
  return (
    <header className="flex flex-col gap-4 bg-brand px-4 py-6 text-on-brand sm:px-6 lg:justify-between lg:gap-12 lg:p-14">
      <p className="flex items-center gap-3 text-xl font-semibold">
        <img src="/favicon.svg" alt="" className="size-10 rounded-[10px] ring-1 ring-on-brand/30" />
        OTC Rescue
      </p>
      <Route />
      <p className="max-w-md text-pretty lg:text-xl lg:leading-relaxed">
        Find another desk for a trade that failed at our own firm, and follow it until it is
        settled.
      </p>
    </header>
  );
}

/** A picture of the sentence below it: past our firm, over another desk, to the settlement. */
function Route() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 420 210"
      className="w-full max-w-lg fill-none stroke-current stroke-[3] max-lg:hidden"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 60h88a28 28 0 0 1 28 28v24a28 28 0 0 0 28 28h236" />
      <path d="M124 60h34" strokeDasharray="1 11" opacity="0.6" />
      <path d="M184 40v40" opacity="0.6" />
      <circle cx="232" cy="140" r="11" className="fill-brand" />
      <path d="m374 126 14 14-14 14" />
      <g className="fill-current stroke-none text-[15px]">
        <text x="8" y="42">
          The trade
        </text>
        <text x="200" y="65">
          Our firm
        </text>
        <text x="194" y="182">
          Another desk
        </text>
        <text x="350" y="182">
          Settled
        </text>
      </g>
    </svg>
  );
}

function noticeOf(reason: SignedOutReason | null, returnTo: string): string | null {
  switch (reason) {
    case 'ended':
      return 'Your session has ended. Sign in to go on where you were.';
    case 'left':
      return 'You are signed out.';
    case 'not-yet':
      return returnTo === HOME ? null : 'Sign in to open the page you were sent.';
    case null:
      return null;
  }
}

interface Missing {
  readonly email?: string;
  readonly password?: string;
}

function SignInForm({ notice }: { notice: string | null }) {
  const { signIn } = useSignIn();
  const email = useRef<HTMLInputElement>(null);
  const password = useRef<HTMLInputElement>(null);
  const [missing, setMissing] = useState<Missing>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [isSending, setIsSending] = useState(false);
  const [isPasswordShown, setIsPasswordShown] = useState(false);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const address = email.current?.value.trim() ?? '';
    const secret = password.current?.value ?? '';
    setFailure(null);
    setMissing({
      ...(address === '' && { email: 'Enter your e-mail address.' }),
      ...(secret === '' && { password: 'Enter your password.' }),
    });
    if (address === '' || secret === '') {
      (address === '' ? email : password).current?.focus();
      return;
    }

    setIsSending(true);
    setIsPasswordShown(false);
    try {
      await signIn(address, secret);
    } catch (error) {
      setFailure(error);
      setIsSending(false);
      password.current?.focus();
      password.current?.select();
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-5">
      {failure !== null ? (
        <SignInFailure error={failure} />
      ) : (
        notice && <Notice kind="info">{notice}</Notice>
      )}
      <Field
        ref={email}
        label="E-mail address"
        type="email"
        name="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        error={missing.email}
        onChange={({ target }) => {
          if (target.value.trim() !== '') setMissing(({ email: _named, ...rest }) => rest);
        }}
      />
      <PasswordField
        ref={password}
        error={missing.password}
        isShown={isPasswordShown}
        onToggle={() => setIsPasswordShown(!isPasswordShown)}
        onEntered={() => setMissing(({ password: _named, ...rest }) => rest)}
      />
      <Button type="submit" busy={isSending} busyText="Signing in…" className="mt-1">
        Sign in
      </Button>
    </form>
  );
}

interface PasswordFieldProps {
  ref: Ref<HTMLInputElement>;
  error: string | undefined;
  isShown: boolean;
  onToggle: () => void;
  onEntered: () => void;
}

function PasswordField({ ref, error, isShown, onToggle, onEntered }: PasswordFieldProps) {
  return (
    <FieldFrame label="Password" error={error}>
      {(control) => (
        <div className="relative">
          <input
            {...control}
            ref={ref}
            type={isShown ? 'text' : 'password'}
            name="password"
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            onChange={({ target }) => {
              if (target.value !== '') onEntered();
            }}
            className={`${controlClasses} h-11 pr-12`}
          />
          <button
            type="button"
            title="Show password"
            aria-pressed={isShown}
            onClick={onToggle}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-quiet hover:text-text aria-pressed:text-accent"
          >
            <span className="sr-only">Show password</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-6 fill-none stroke-current stroke-2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
              <circle cx="12" cy="12" r="3" />
              {isShown && <path d="M4 20 20 4" />}
            </svg>
          </button>
        </div>
      )}
    </FieldFrame>
  );
}

function SignInFailure({ error }: { error: unknown }) {
  if (error instanceof ApiFailure && error.code === 'TOO_MANY_ATTEMPTS') {
    return (
      <Notice kind="danger" title="This address is locked">
        After 5 wrong passwords in a row it stays locked for 15 minutes, counted from the fifth.
        Until then the right password is refused too.
      </Notice>
    );
  }
  const isWrong = error instanceof ApiFailure && error.code === 'WRONG_CREDENTIALS';
  return (
    <Notice kind="danger" title="You are not signed in">
      {failureWords(error)}
      {isWrong && ' After 5 wrong passwords in a row, the address is locked for 15 minutes.'}
    </Notice>
  );
}
