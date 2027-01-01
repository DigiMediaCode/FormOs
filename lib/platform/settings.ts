import "server-only";

import { existsSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { cache } from "react";
import { prisma } from "@/lib/prisma";

export type PlatformSettings = {
  siteName: string;
  metaTitle: string;
  metaDescription: string;
  socialImageUrl: string;
  logoUrl: string;
  faviconUrl: string;
  companyName: string;
  footerProjectText: string;
  supportEmail: string;
  contactEmail: string;
  privacyPolicyUrl: string;
  termsUrl: string;
  dataSecurityUrl: string;
  contactUrl: string;
  showLandingPageAds: boolean;
  showPublicFormAds: boolean;
  enablePoweredByBranding: boolean;
  adsEnabled: boolean;
  adsenseClientId: string;
  landingTopAdSlot: string;
  landingMiddleAdSlot: string;
  landingBottomAdSlot: string;
  publicFormAdSlot: string;
  publicFormAdFrequency: number;
  publicFormAdLabel: string;
  trialEnabled: boolean;
  trialDays: number;
  emailHeaderText: string;
  emailFooterText: string;
  emailHeaderHtml: string;
  emailFooterHtml: string;
  turnstileEnabled: boolean;
  turnstileSiteKey: string;
  turnstileSecretKey: string;
};

const PLATFORM_SETTING_KEYS = [
  "siteName",
  "metaTitle",
  "metaDescription",
  "socialImageUrl",
  "logoUrl",
  "faviconUrl",
  "companyName",
  "footerProjectText",
  "supportEmail",
  "contactEmail",
  "privacyPolicyUrl",
  "termsUrl",
  "dataSecurityUrl",
  "contactUrl",
  "showLandingPageAds",
  "showPublicFormAds",
  "enablePoweredByBranding",
  "adsEnabled",
  "adsenseClientId",
  "landingTopAdSlot",
  "landingMiddleAdSlot",
  "landingBottomAdSlot",
  "publicFormAdSlot",
  "publicFormAdFrequency",
  "publicFormAdLabel",
  "trialEnabled",
  "trialDays",
  "emailHeaderText",
  "emailFooterText",
  "emailHeaderHtml",
  "emailFooterHtml",
  "turnstileEnabled",
  "turnstileSiteKey",
  "turnstileSecretKey",
] as const;

type PlatformSettingKey = (typeof PLATFORM_SETTING_KEYS)[number];

function publicFileExists(path: string) {
  return existsSync(join(process.cwd(), "public", path.replace(/^\/+/, "")));
}

function defaultLogoUrl() {
  if (publicFileExists("/formos-logo-v2.png")) {
    return "/formos-logo-v2.png";
  }

  if (publicFileExists("/formos-logo.png")) {
    return "/formos-logo.png";
  }

  if (publicFileExists("/pdf-logo.png")) {
    return "/pdf-logo.png";
  }

  return "";
}

function defaultFaviconUrl() {
  return publicFileExists("/favicon.ico") ? "/favicon.ico" : "";
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  siteName: "FormOS",
  metaTitle: "FormOS — Online Form Builder",
  metaDescription:
    "Create online forms, agreements, signatures, file uploads, and completed PDFs with FormOS.",
  socialImageUrl: "",
  logoUrl: defaultLogoUrl(),
  faviconUrl: defaultFaviconUrl(),
  companyName: "Health Techknowlogic Pty Ltd",
  footerProjectText: "FormOS is a project of Health Techknowlogic Pty Ltd.",
  supportEmail: "",
  contactEmail: "",
  privacyPolicyUrl: "/privacy-policy",
  termsUrl: "/terms-of-service",
  dataSecurityUrl: "/data-security",
  contactUrl: "/contact",
  showLandingPageAds: false,
  showPublicFormAds: false,
  enablePoweredByBranding: true,
  adsEnabled: false,
  adsenseClientId: "",
  landingTopAdSlot: "",
  landingMiddleAdSlot: "",
  landingBottomAdSlot: "",
  publicFormAdSlot: "",
  publicFormAdFrequency: 4,
  publicFormAdLabel: "Sponsored",
  trialEnabled: true,
  trialDays: 14,
  emailHeaderText: "",
  emailFooterText: "",
  emailHeaderHtml: "",
  emailFooterHtml: "",
  turnstileEnabled: false,
  turnstileSiteKey: "",
  turnstileSecretKey: "",
};

function isPlatformSettingKey(key: string): key is PlatformSettingKey {
  return PLATFORM_SETTING_KEYS.includes(key as PlatformSettingKey);
}

function readSettingString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readSettingBoolean(value: unknown) {
  return value === true;
}

function readSettingNumber(value: unknown, fallback: number) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function hasHtmlOrScript(value: string) {
  return /<[^>]*>|javascript:|data:/i.test(value);
}

function isSafeSettingText(value: string) {
  return !hasHtmlOrScript(value);
}

function sanitizeEmailPartialHtml(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, "")
    .replace(/<embed\b[^>]*\/?>/gi, "")
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "")
    .replace(/\s+(href|src)\s*=\s*javascript:[^\s>]*/gi, "");
}

function validatePlainTextSettings(settings: PlatformSettings) {
  const textFields: Array<[keyof PlatformSettings, string]> = [
    ["companyName", "Company name"],
    ["footerProjectText", "Footer project text"],
    ["supportEmail", "Support email"],
    ["contactEmail", "Contact email"],
    ["emailHeaderText", "Email header text"],
    ["emailFooterText", "Email footer text"],
    ["adsenseClientId", "AdSense client ID"],
    ["landingTopAdSlot", "Landing top ad slot"],
    ["landingMiddleAdSlot", "Landing middle ad slot"],
    ["landingBottomAdSlot", "Landing bottom ad slot"],
    ["publicFormAdSlot", "Public form ad slot"],
    ["publicFormAdLabel", "Public form ad label"],
    ["turnstileSiteKey", "Turnstile site key"],
    ["turnstileSecretKey", "Turnstile secret key"],
  ];

  for (const [key, label] of textFields) {
    const value = settings[key];
    if (typeof value === "string" && !isSafeSettingText(value)) {
      throw new Error(`${label} must be plain text. Do not paste scripts or HTML.`);
    }
  }
}

export function isSafePublicUrlOrPath(value: string) {
  const trimmed = value.trim();

  if (!trimmed) {
    return true;
  }

  if (hasHtmlOrScript(trimmed)) {
    return false;
  }

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.includes("\\") && !/[\s<>]/.test(trimmed);
  }

  try {
    const url = new URL(trimmed);

    if (url.protocol === "https:") {
      return true;
    }

    return process.env.NODE_ENV !== "production" && url.protocol === "http:";
  } catch {
    return false;
  }
}

// Called from the root layout, footer, metadata and many pages, so dedupe it to
// one database read per request.
export const getPlatformSettings = cache(async (): Promise<PlatformSettings> => {
  const rows = await prisma.platformSetting.findMany({
    where: {
      key: {
        in: [...PLATFORM_SETTING_KEYS],
      },
    },
    select: {
      key: true,
      value: true,
    },
  });
  const settings = { ...DEFAULT_PLATFORM_SETTINGS };

  for (const row of rows) {
    if (isPlatformSettingKey(row.key)) {
      if (typeof DEFAULT_PLATFORM_SETTINGS[row.key] === "boolean") {
        settings[row.key] = readSettingBoolean(row.value) as never;
      } else if (typeof DEFAULT_PLATFORM_SETTINGS[row.key] === "number") {
        settings[row.key] = readSettingNumber(
          row.value,
          DEFAULT_PLATFORM_SETTINGS[row.key] as number,
        ) as never;
      } else {
        settings[row.key] = readSettingString(row.value) as never;
      }
    }
  }

  return settings;
});

export async function getPlatformSettingValue(key: PlatformSettingKey) {
  const settings = await getPlatformSettings();
  return settings[key];
}

export async function updatePlatformSettings(input: PlatformSettings) {
  const nextSettings: PlatformSettings = {
    siteName: input.siteName.trim() || DEFAULT_PLATFORM_SETTINGS.siteName,
    metaTitle: input.metaTitle.trim() || DEFAULT_PLATFORM_SETTINGS.metaTitle,
    metaDescription:
      input.metaDescription.trim() || DEFAULT_PLATFORM_SETTINGS.metaDescription,
    socialImageUrl: input.socialImageUrl.trim(),
    logoUrl: input.logoUrl.trim(),
    faviconUrl: input.faviconUrl.trim(),
    companyName: input.companyName.trim(),
    footerProjectText:
      input.footerProjectText.trim() || DEFAULT_PLATFORM_SETTINGS.footerProjectText,
    supportEmail: input.supportEmail.trim(),
    contactEmail: input.contactEmail.trim(),
    privacyPolicyUrl: input.privacyPolicyUrl.trim() || "/privacy-policy",
    termsUrl: input.termsUrl.trim() || "/terms-of-service",
    dataSecurityUrl: input.dataSecurityUrl.trim() || "/data-security",
    contactUrl: input.contactUrl.trim() || "/contact",
    showLandingPageAds: Boolean(input.showLandingPageAds),
    showPublicFormAds: Boolean(input.showPublicFormAds),
    enablePoweredByBranding: Boolean(input.enablePoweredByBranding),
    adsEnabled: Boolean(input.adsEnabled),
    adsenseClientId: input.adsenseClientId.trim(),
    landingTopAdSlot: input.landingTopAdSlot.trim(),
    landingMiddleAdSlot: input.landingMiddleAdSlot.trim(),
    landingBottomAdSlot: input.landingBottomAdSlot.trim(),
    publicFormAdSlot: input.publicFormAdSlot.trim(),
    publicFormAdFrequency: Math.min(
      10,
      Math.max(3, Number(input.publicFormAdFrequency) || 4),
    ),
    publicFormAdLabel:
      input.publicFormAdLabel.trim() || DEFAULT_PLATFORM_SETTINGS.publicFormAdLabel,
    trialEnabled: Boolean(input.trialEnabled),
    trialDays: Math.min(365, Math.max(1, Number(input.trialDays) || 14)),
    emailHeaderText: input.emailHeaderText.trim(),
    emailFooterText: input.emailFooterText.trim(),
    emailHeaderHtml: sanitizeEmailPartialHtml(input.emailHeaderHtml.trim()),
    emailFooterHtml: sanitizeEmailPartialHtml(input.emailFooterHtml.trim()),
    turnstileEnabled: Boolean(input.turnstileEnabled),
    turnstileSiteKey: input.turnstileSiteKey.trim(),
    turnstileSecretKey: input.turnstileSecretKey.trim(),
  };

  if (!isSafePublicUrlOrPath(nextSettings.logoUrl)) {
    throw new Error("Logo URL must be a path starting with / or a valid HTTPS URL.");
  }

  if (!isSafePublicUrlOrPath(nextSettings.faviconUrl)) {
    throw new Error("Favicon URL must be a path starting with / or a valid HTTPS URL.");
  }

  if (!isSafePublicUrlOrPath(nextSettings.socialImageUrl)) {
    throw new Error(
      "Social share image URL must be empty, a path starting with /, or a valid HTTPS URL.",
    );
  }

  for (const key of [
    "privacyPolicyUrl",
    "termsUrl",
    "dataSecurityUrl",
    "contactUrl",
  ] as const) {
    if (!isSafePublicUrlOrPath(nextSettings[key])) {
      throw new Error(`${key} must be a path starting with / or a valid HTTPS URL.`);
    }
  }

  validatePlainTextSettings(nextSettings);

  await Promise.all(
    PLATFORM_SETTING_KEYS.map((key) =>
      prisma.platformSetting.upsert({
        where: {
          key,
        },
        create: {
          key,
          value: nextSettings[key] as unknown as Prisma.InputJsonValue,
        },
        update: {
          value: nextSettings[key] as unknown as Prisma.InputJsonValue,
        },
      }),
    ),
  );

  return nextSettings;
}

export function canRenderLocalPublicAsset(path: string) {
  if (!path.startsWith("/") || path.startsWith("//")) {
    return false;
  }

  if (path.startsWith("/media/")) {
    return true;
  }

  return publicFileExists(path);
}

export function getRenderablePlatformLogoUrl(settings: Pick<PlatformSettings, "logoUrl">) {
  if (settings.logoUrl.startsWith("https://")) {
    return settings.logoUrl;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    settings.logoUrl.startsWith("http://")
  ) {
    return settings.logoUrl;
  }

  if (canRenderLocalPublicAsset(settings.logoUrl)) {
    return settings.logoUrl;
  }

  const fallbackLogoUrl = defaultLogoUrl();
  return fallbackLogoUrl || "";
}

export function getAbsolutePublicUrl(pathOrUrl: string, appUrl: string) {
  const trimmed = pathOrUrl.trim();

  if (!trimmed || !isSafePublicUrlOrPath(trimmed)) {
    return "";
  }

  if (trimmed.startsWith("https://")) {
    return trimmed;
  }

  if (process.env.NODE_ENV !== "production" && trimmed.startsWith("http://")) {
    return trimmed;
  }

  if (trimmed.startsWith("/")) {
    return new URL(trimmed, `${appUrl.replace(/\/+$/, "")}/`).toString();
  }

  return "";
}

export function getAbsoluteSocialImageUrl(
  settings: Pick<PlatformSettings, "socialImageUrl">,
  appUrl: string,
) {
  return getAbsolutePublicUrl(settings.socialImageUrl, appUrl);
}
