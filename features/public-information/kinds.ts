export const bulletinKinds = {
  ALERT: "Flood alert",
  UPDATE: "Update",
  CAMP: "Relief camp",
  CONTACT: "Emergency contact",
  SAFETY: "Safety guidance",
  SUPPORT: "Relief and support",
  STATISTIC: "Public statistic",
} as const;

export type BulletinKind = keyof typeof bulletinKinds;
