import type { MomentKind } from '../api/types';
import { KIND_INFO } from '../ui/kinds';
import './addButtons.css';

const ADD_CLASS: Record<MomentKind, string> = { SCENE: 'is-scene', LINE: 'is-line', CHARACTER: 'is-character' };

/** "Add scene", "Add line", "Add character moment", each with its key. */
export function AddButtons({ onAdd, keys = false }: { onAdd: (kind: MomentKind) => void; keys?: boolean }) {
  return (
    <div className="adds">
      {(['SCENE', 'LINE', 'CHARACTER'] as MomentKind[]).map((kind) => {
        const { Icon, word } = KIND_INFO[kind];
        return (
          <button key={kind} type="button" className={`add-kind ${ADD_CLASS[kind]}`} onClick={() => onAdd(kind)}>
            <Icon />
            Add {word.toLowerCase()}
            {keys && <kbd aria-hidden="true">{kind[0]}</kbd>}
          </button>
        );
      })}
    </div>
  );
}
