import { useRef, useState, type ComponentRef } from 'react';
import type { TextInput } from 'react-native';
import { useSession } from '@/auth/session';
import { Action, Copy, Field, Panel, Screen, Status, Title } from '@/components/ui';
import { errorMessage } from '@/data/api';

export default function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const emailInput = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (submitting.current) return;
    const address = email.trim();
    if (!address || !password) {
      setError('Enter your work email and password.');
      (address ? passwordInput : emailInput).current?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      await signIn({ email: address, password });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen fullScreen centered>
      <Title>Lift Station Maintenance</Title>
      <Panel>
        <Title section>Sign in</Title>
        <Copy muted>Use the account issued by your maintenance team.</Copy>
        <Field
          ref={emailInput}
          label="Work email"
          autoCapitalize="none"
          autoComplete="username"
          keyboardType="email-address"
          autoCorrect={false}
          editable={!busy}
          value={email}
          onChangeText={setEmail}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordInput.current?.focus()}
        />
        <Field
          ref={passwordInput}
          label="Password"
          autoCapitalize="none"
          autoComplete="current-password"
          autoCorrect={false}
          secureTextEntry
          editable={!busy}
          value={password}
          onChangeText={setPassword}
          returnKeyType="go"
          onSubmitEditing={() => { void submit(); }}
        />
        {error ? <Status message={error} error /> : null}
        <Action label={busy ? 'Signing in…' : 'Sign in'} busy={busy} onPress={() => { void submit(); }} />
      </Panel>
    </Screen>
  );
}
