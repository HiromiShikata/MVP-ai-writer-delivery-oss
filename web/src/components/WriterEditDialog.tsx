import { Button, Dialog, Input, Textarea } from './ui';
import { FormField } from './Shared';

export function WriterEditDialog({
  open,
  name,
  persona,
  error,
  onNameChange,
  onPersonaChange,
  onSubmit,
  onClose,
}: {
  open: boolean;
  name: string;
  persona: string;
  error: string | null;
  onNameChange: (name: string) => void;
  onPersonaChange: (persona: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}): JSX.Element {
  return (
    <Dialog
      open={open}
      title="ライターを直す"
      onClose={onClose}
      webOperationMenusEnabled
      actions={
        <Button
          type="submit"
          form="writer-form"
          variant="primary"
          style={{ whiteSpace: 'nowrap' }}
          disabled={!name.trim() || !persona.trim()}
        >
          保存
        </Button>
      }
    >
      <form
        id="writer-form"
        onSubmit={onSubmit}
        className="profile-grid"
        style={{ alignItems: 'start' }}
      >
        <FormField label="名前">
          <Input
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            required
          />
        </FormField>
        <FormField label="人物像">
          <Textarea
            value={persona}
            onChange={(event) => onPersonaChange(event.target.value)}
            required
          />
        </FormField>
      </form>
      {error && <p className="field-error">{error}</p>}
    </Dialog>
  );
}
