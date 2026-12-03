import { istDateOf } from '@way2meal/shared';

/** Today's date in IST, computed in the browser (pages render per request). */
export const todayIst = () => istDateOf(new Date());
