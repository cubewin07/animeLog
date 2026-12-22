import type { MomentKind } from '../api/types';
import { CharacterIcon, LineIcon, SceneIcon } from './icons';

export const KIND_INFO: Record<MomentKind, { word: string; className: string; Icon: typeof SceneIcon }> = {
  SCENE: { word: 'Scene', className: 'kind-scene', Icon: SceneIcon },
  LINE: { word: 'Line', className: 'kind-line', Icon: LineIcon },
  CHARACTER: { word: 'Character moment', className: 'kind-character', Icon: CharacterIcon },
};

/** "Scene", "Line · Okabe", "Character moment", in the kind's colour with its icon. */
export function KindLabel({ kind, who }: { kind: MomentKind; who?: string }) {
  const { word, className, Icon } = KIND_INFO[kind];
  return (
    <span className={`kind-label ${className}`}>
      <Icon />
      {who ? `${word} · ${who}` : word}
    </span>
  );
}
