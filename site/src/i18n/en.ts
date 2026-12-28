/** Teksty strony (EN). Kluczowe hasła pochodzą z dokumentu „Mileva – Lean Canvas i plan przekazu”. */
import { FAQ_EN } from './geo';
const en = {
  "nav": [
    "Features",
    "For fleets",
    "Security",
    "Get started",
    "Pricing",
    "FAQ"
  ],
  "login": "Log in",
  "try": "Request access",
  "tryLong": "Request access",
  "how": "How it works",
  "eyebrow": "An app for Tesla owners",
  "pos": "Your place for Tesla statistics and analytics",
  "h1a": "Your car's whole history",
  "h1b": "in one place.",
  "sub": "Statistics and analytics for every drive, every charge and every cent, collected automatically. In your browser, in English or Polish, with data on a server in the EU.",
  "trialNote": "14 days free, no card needed. Nothing to install. Works on desktop, tablet and phone.",
  "probK": "Sound familiar?",
  "probT1": "The car's app shows now.",
  "probT2": "Mileva shows everything that came before.",
  "problems": [
    {
      "t": "No history",
      "d": "You see the car's status right now. You don't see how you drove over the past month."
    },
    {
      "t": "No real costs",
      "d": "You don't know what 100 km costs when charging at home, on AC or at a fast charger."
    },
    {
      "t": "Battery uncertainty",
      "d": "It's hard to tell whether the battery is losing capacity and whether the car charges as fast as it should."
    }
  ],
  "pilK": "Statistics and analytics",
  "pilT": "Three areas of analysis. No manual logging.",
  "pillars": [
    {
      "k": "History",
      "t": "Nothing to write down.",
      "d": "Mileva remembers every drive and every charge.",
      "p": [
        "Drives and routes on a map",
        "Charging history",
        "Monthly statistics",
        "Import history from Tessie",
        "Data export"
      ]
    },
    {
      "k": "Costs in your currency",
      "t": "Know what a kilometre really costs you.",
      "d": "At your tariffs, compared with a petrol car.",
      "p": [
        "Cost of every charge",
        "Supercharger bills and PDF invoices",
        "Cost per 100 km",
        "Energy lost while parked"
      ]
    },
    {
      "k": "Battery and car",
      "t": "See the condition of your battery and car.",
      "d": "Calculated from your own charging sessions, not generic tables.",
      "p": [
        "Battery health and degradation",
        "Battery report PDF for a car buyer",
        "DC charging curve compared with your typical one",
        "Warranty and service history"
      ]
    }
  ],
  "pilMore": ["More about drives and routes","More about costs","More about the battery"],
  "heatMore": "More about the heatmap",
  "allFeatures": "See all features with screenshots",
  "heatK": "Heatmap",
  "heatT": "See where you drive most.",
  "heatD": "All your drives on one map. One-off trips are blue, and the more often you take a road, the redder it gets.",
  "heatP": ["Any period: a week, a month or a whole year", "Narrow the period with one click on the chart", "Maps served from our own server, no third-party tracking", "Only if you agree to location recording"],
  "heatAlt": "Drive heatmap in Mileva: the most frequent roads are red, rare ones blue",
  "heatNote": "Screenshot shows sample demo drives.",
  "extraK": "Also in Mileva",
  "extras": [
    {
      "t": "Live status",
      "d": "Battery, range, temperatures and locks, refreshed from telemetry."
    },
    {
      "t": "Update history",
      "d": "Your car's software versions with installation dates."
    },
    {
      "t": "Many cars, one account",
      "d": "Switch between cars in one click."
    },
    {
      "t": "API on request",
      "d": "Your data in Home Assistant, iPhone Shortcuts and spreadsheets. Access after you contact us."
    }
  ],
  "splitK": "Who it is for",
  "splitT": "One car or a whole fleet",
  "split": [
    { "t": "For you", "d": "The history of drives, charging, costs and battery of your Tesla. Works for many cars on one account too, and for a small company without a fleet.", "a": "See the features" },
    { "t": "For fleets", "d": "The same for every car, plus a panel of the whole fleet, reports for accounting and access for your team.", "a": "See the fleet version" }
  ],
  "secK": "Security",
  "secT": "Your data under your control",
  "secMain": {
    "t": "Read-only. No commands to your car.",
    "d": "Mileva only reads and analyses data. It does not ask for permission to control the doors or climate or to wake the car. The one exception is optional: Tesla provides Supercharger history with invoices only together with the charging management permission. You turn it on separately, and Mileva still only reads your bills."
  },
  "security": [
    {
      "t": "EU server, data yours alone",
      "d": "The database and backups are on a server in Italy. Everyone sees only their own cars and history. Export or delete your account at any time."
    },
    {
      "t": "Encrypted tokens",
      "d": "Access to your car is stored encrypted. We never see your Tesla account password."
    },
    {
      "t": "Two-factor sign-in",
      "d": "Authenticator app codes and backup codes."
    },
    {
      "t": "Location only with consent",
      "d": "Without consent we store no location. Maps run on our own server, with no tracking."
    }
  ],
  "secNote": "To be clear: Tesla may change the rules for data access. The FAQ explains what happens then.",
  "stepK": "Get started",
  "stepT": "Three steps to your first analysis",
  "steps": [
    {
      "t": "Request access",
      "d": "Fill in a short form and we will create your account. The first 14 days are free, no card needed."
    },
    {
      "t": "Connect your Tesla account",
      "d": "Sign in on Tesla's website and add Mileva's key in the car. You never give us your password."
    },
    {
      "t": "Drive as usual",
      "d": "Drives and charging sessions land in your history automatically."
    }
  ],
  "apiK": "For integrations",
  "apiT": "Your data in your tools",
  "apiSub": "A read-only REST API v1 with keys and scopes you choose. It is available on request: write to us and we will send you access and the documentation.",
  "apiCta": "Ask about the API",
  "priceK": "Pricing",
  "priceT": "Pay per car. Extra cars cost less.",
  "priceSub": "The first 14 days are free, no card needed. You only pay once you decide to subscribe.",
  "cars": "Number of cars",
  "tiers": ["First car", "Cars 2 to 5, each", "From the 6th car, each"],
  "total": "Total per month",
  "payNote": "You pay for one month in advance. Nothing renews by itself: we e-mail you a reminder before the month ends.",
  "incl": [
    "Every feature and update",
    "Data export, API on request",
    "Cancel at any time",
    "Email support"
  ],
  "priceFoot": "Prices per month, including VAT. We accept payments from 29 January 2027 at the earliest.",
  "faqK": "FAQ",
  "faqT": "Frequently asked questions",
  "faq": FAQ_EN,
  "ctaT": "Start building your Tesla's history",
  "ctaSub": "14 days free, no card needed. No app to install.",
  "aboutK": "Mileva at a glance",
  "aboutT": "Key facts",
  "faqMore": { "compare": "See the comparison", "api": "Contact us", "price": "Go to pricing" },
  "foot": [
    "Features",
    "Terms",
    "Privacy policy",
    "Contact",
    "Comparison with other apps",
    "For fleets",
    "Sub-processors"
  ],
  "disc": "Mileva is an independent app and is not affiliated with or sponsored by Tesla, Inc. Tesla is a trademark of Tesla, Inc.",
  "copy": "© 2026 Mileva",
  "operator": "Mileva is operated by {name}",
  "taxId": "VAT ID",
  "companyCountry": ", Poland",
  "court": "District Court in Bielsko-Biała, 8th Commercial Division of the National Court Register",
  "capital": "Share capital: PLN 5,000",
  "companyLink": "Full company details",
  "companyT": "Company details",
  "companyDesc": "Details of the company that operates Mileva: name, address, VAT ID, KRS number and share capital.",
  "metaTitle": "Mileva – an app for Tesla owners: drives, costs, battery",
  "metaDesc": "Your Tesla's whole history in one place: drives, charging, costs and battery health. In your browser, nothing to install. 14 days free.",
  "skip": "Skip to content",
  "langLabel": "Language",
  "menu": "Menu",
  "close": "Close",
  "footNav": "Footer",
  "legalDate": { "terms": "Applies from 26 December 2026.", "privacy": "Applies from 29 December 2026.", "processors": "As of 28 December 2026." },
  "processorsT": "Sub-processors",
  "legalDesc": {
    "terms": "The rules for using Mileva: account, Tesla connection, fees, right of withdrawal and complaints.",
    "privacy": "What data Mileva collects, why, for how long, where it is stored and what rights you have.",
    "processors": "Companies that process data on behalf of Mileva: what we use them for, what data they receive and where."
  },
  "back": "Back to the home page",
  "nfT": "Page not found",
  "nfD": "The address may have changed. Go back to Mileva's home page.",
  "altPanel": "Mileva dashboard in a browser: battery, range and charging",
  "altPhone": "Mileva in a phone browser",
  "altPil": [
    "Drive history in Mileva",
    "Distance and driving cost day by day in Mileva",
    "DC charging curve in Mileva"
  ],
  "minus": "One car fewer",
  "plus": "One car more",
  "mock": {
    "date": "Saturday, 19 December",
    "title": "Quicksilver is resting",
    "online": "Online",
    "parked": "Parked",
    "locked": "Locked",
    "time": "19 Dec, 11:40",
    "details": "Show details",
    "range": "Range",
    "inside": "Inside",
    "outside": "Outside",
    "odo": "Odometer",
    "odoVal": "28,888",
    "charges": "Charging · 7 days",
    "chargesVal": "60.0",
    "chargesUnit": "kWh · 44 zł",
    "days": ["Fr", "Sa", "Su", "Mo", "Tu", "We", "Th"],
    "lastDrive": "Last drive",
    "lastDriveVal": "18 Dec, 17:05",
    "eff": "Efficiency · 30 days",
    "effVal": "152",
    "battery": "Battery health",
    "batteryVal": "96.8 %",
    "more": "Details",
    "limit": "limit 80%",
    "odo2": "19,320",
    "chg2": "108.6",
    "tabs": ["Dashboard", "Drives", "Battery", "Charging", "Analytics"]
  }
};

export default en;
