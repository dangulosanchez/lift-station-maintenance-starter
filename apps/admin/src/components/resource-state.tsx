import { Button, Notice } from "./controls";

export function ResourceState({ loading, error, retry }: { loading?: string; error?: string; retry: () => void }) {
  return (
    <div className="stack">
      <Notice>{loading}</Notice>
      <Notice kind="error">{error}</Notice>
      {error && <Button variant="secondary" onClick={retry}>Try again</Button>}
    </div>
  );
}
