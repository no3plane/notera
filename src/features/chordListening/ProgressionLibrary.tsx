import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { KEY_MODE_LABELS, listeningKeyInMode, resolveChords } from './harmony';
import type { KeyMode, ListeningChord, ListeningKey } from './harmony';
import { PROGRESSION_NAME_LIMIT } from './savedProgressions';
import type { SavedProgression } from './savedProgressions';

export function PlayIcon({ playing = false }: { playing?: boolean }) {
  return <span aria-hidden="true" className={`listening-play-icon${playing ? ' is-stop' : ''}`} />;
}

function ProgressionDialog({
  title,
  drawer = false,
  onDismiss,
  children,
}: {
  title: string;
  drawer?: boolean;
  onDismiss: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    element.querySelector('input')?.focus();
  }, []);

  function close() {
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog
      ref={dialog}
      className={`progression-dialog${drawer ? ' progression-drawer' : ''}`}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="progression-dialog-content">
        <header className="progression-dialog-heading">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="progression-close" aria-label="关闭" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        {children(close)}
      </div>
    </dialog>
  );
}

export function SaveProgressionDialog({
  defaultName,
  onDismiss,
  onSave,
}: {
  defaultName: string;
  onDismiss: () => void;
  onSave: (name: string) => boolean;
}) {
  const [name, setName] = useState(defaultName);
  const [failed, setFailed] = useState(false);

  return (
    <ProgressionDialog title="保存进行" onDismiss={onDismiss}>
      {(close) => (
        <form
          className="progression-save-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (onSave(name)) close();
            else setFailed(true);
          }}
        >
          <label>
            进行名称
            <input
              type="text"
              value={name}
              placeholder={defaultName}
              maxLength={PROGRESSION_NAME_LIMIT}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          {failed && (
            <p className="progression-save-error" role="alert">
              暂时无法保存，请重试。
            </p>
          )}
          <div className="progression-save-actions">
            <button type="submit" className="listening-primary">
              保存
            </button>
          </div>
        </form>
      )}
    </ProgressionDialog>
  );
}

export function ProgressionLibrary({
  entries,
  tonic,
  mode,
  playingId,
  playingIndex,
  onDismiss,
  onPlay,
  onLoad,
  onDelete,
}: {
  entries: SavedProgression[];
  tonic: ListeningKey;
  mode: KeyMode;
  playingId: string | null;
  playingIndex: number;
  onDismiss: () => void;
  onPlay: (id: string, chords: ListeningChord[]) => void;
  onLoad: (entry: SavedProgression) => void;
  onDelete: (id: string) => boolean;
}) {
  const [pendingDelete, setPendingDelete] = useState<{ id: string; failed?: boolean } | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);

  return (
    <ProgressionDialog title="我的进行" drawer onDismiss={onDismiss}>
      {(close) =>
        entries.length ? (
          <ul className="saved-progression-list">
            {entries.map((entry) => {
              const key = listeningKeyInMode(tonic, mode, entry.mode);
              const chords = resolveChords(key, entry.mode, entry.steps);
              const playing = playingId === entry.id;
              const confirming = pendingDelete?.id === entry.id;
              return (
                <li key={entry.id}>
                  <div className="progression-entry">
                    <strong>{entry.name}</strong>
                    <span>
                      {key} {KEY_MODE_LABELS[entry.mode]}
                    </span>
                    <ol className="progression-entry-chords" aria-label="和弦顺序">
                      {chords.map((chord, index) => (
                        <li key={index} data-playing={playing && index === playingIndex}>
                          <span aria-label={`${chord.roman} ${chord.symbol}`}>{chord.symbol}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className="progression-entry-actions">
                    <button
                      type="button"
                      className="progression-row-play"
                      aria-label={`${playing ? '停止' : '试听'} ${entry.name}`}
                      onClick={() => onPlay(entry.id, chords)}
                    >
                      <PlayIcon playing={playing} />
                    </button>
                    <button
                      type="button"
                      className="progression-text-action"
                      aria-label={`载入 ${entry.name}`}
                      onClick={() => {
                        onLoad(entry);
                        close();
                      }}
                    >
                      载入
                    </button>
                    <button
                      type="button"
                      className="progression-row-delete"
                      title="删除进行"
                      aria-label={`删除 ${entry.name}`}
                      aria-expanded={confirming}
                      onClick={(event) => {
                        deleteTrigger.current = event.currentTarget;
                        setPendingDelete({ id: entry.id });
                      }}
                    >
                      <Icon name="trash" />
                    </button>
                  </div>
                  {confirming && (
                    <div className="progression-delete-confirm">
                      <p>{pendingDelete.failed ? '暂时无法删除，请重试。' : '删除这条进行？'}</p>
                      <button
                        autoFocus
                        type="button"
                        className="progression-text-action"
                        onClick={() => {
                          setPendingDelete(null);
                          deleteTrigger.current?.focus();
                        }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="progression-confirm-action"
                        aria-label={`确认删除 ${entry.name}`}
                        onClick={(event) => {
                          if (!onDelete(entry.id)) {
                            setPendingDelete({ id: entry.id, failed: true });
                            return;
                          }
                          setPendingDelete(null);
                          event.currentTarget
                            .closest('dialog')
                            ?.querySelector<HTMLButtonElement>('.progression-close')
                            ?.focus();
                        }}
                      >
                        删除
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="progression-library-empty">
            拼好一条进行后，点「保存这条」就能在这里重听。
          </p>
        )
      }
    </ProgressionDialog>
  );
}
