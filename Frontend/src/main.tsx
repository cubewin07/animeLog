// Two apps share this bundle until the moments redesign replaces the old one (Stage 6).
// Each loads its own styles, so the old Keyframe CSS never reaches the new shell.
import { isRedesignPath } from './redesign/basePath';

if (isRedesignPath(window.location.pathname)) {
  void import('./redesign/main');
} else {
  void import('./legacyMain');
}
