/**
 * Detects Smart TV browsers including Amazon Fire TV Stick (Silk Browser),
 * Android TV, Google TV, Samsung Tizen, LG webOS, Roku, Bravia, Mi TV, etc.
 */
const TV_UA_PATTERN =
  /\b(Silk|AFT[A-Z0-9]{1,5}|AmazonFireTV|FireTV|SmartTV|SMART-TV|Tizen|Web0S|webOS|NetCast|Android TV|GoogleTV|Bravia|BRAVIA|CrKey|Roku|HbbTV|Viera|PlayStation|Xbox|Nintendo|AppleTV|MiTV|MIBOX|TV Safari|Opera TV)\b/i;

const MOBILE_PHONE_PATTERN = /\b(iPhone|iPod|Windows Phone|BlackBerry)\b/i;

export function isSmartTvUserAgent(ua: string): boolean {
  if (!ua || typeof ua !== "string") return false;
  if (MOBILE_PHONE_PATTERN.test(ua)) return false;
  // Ignore plain Android mobile phones unless a TV token (Silk, AFT*, Android TV, etc.) matches
  return TV_UA_PATTERN.test(ua);
}
