/** Teksty strony (EN). Kluczowe hasła pochodzą z dokumentu „Mileva – Lean Canvas i plan przekazu”. */
const en = {
  "nav": [
    "Features",
    "Security",
    "Get started",
    "Pricing",
    "FAQ"
  ],
  "login": "Log in",
  "try": "Try 14 days",
  "tryLong": "Try it free for 14 days",
  "how": "How it works",
  "eyebrow": "For Tesla owners",
  "pos": "Your place for Tesla statistics and analytics",
  "h1a": "Your Tesla's whole history",
  "h1b": "in one place.",
  "sub": "Statistics and analytics for every drive, every charge and every cent, collected automatically. In your browser, in English or Polish, with data in the EU.",
  "trialNote": "No app to install. Works on desktop, tablet and phone.",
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
        "Data export"
      ]
    },
    {
      "k": "Costs in your currency",
      "t": "Know what a kilometre really costs you.",
      "d": "At your tariffs, compared with a petrol car.",
      "p": [
        "Cost of every charge",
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
        "DC charging curve compared with your typical one",
        "Warranty and service history"
      ]
    }
  ],
  "extraK": "Also in Mileva",
  "extras": [
    {
      "t": "Live status",
      "d": "Battery, range, temperatures and locks, refreshed from telemetry."
    },
    {
      "t": "Notifications",
      "d": "Charging finished, a window left open, a tyre losing pressure."
    },
    {
      "t": "Several cars, one account",
      "d": "Switch between cars in one click."
    },
    {
      "t": "Public API",
      "d": "Your data in Home Assistant, iPhone Shortcuts and spreadsheets."
    }
  ],
  "secK": "Security",
  "secT": "Your data stays in the EU",
  "secMain": {
    "t": "Read-only. No commands to your car.",
    "d": "Mileva does not ask for permission to control your Tesla, so it cannot unlock the doors, start charging, turn on climate control or wake the car. It only reads and analyses data. Even if someone took over our server, they could not send a command to your car through it."
  },
  "security": [
    {
      "t": "Servers in the European Union",
      "d": "Data is stored and processed in the EU, in line with the GDPR."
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
      "t": "Create an account",
      "d": "Email and password. The first 14 days are free."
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
  "apiSub": "A public REST API v1 with OpenAPI 3.1 docs. Read-only keys with the scopes you choose.",
  "apiCta": "API documentation",
  "priceK": "Pricing",
  "priceT": "Pay per car. Extra cars cost less.",
  "priceSub": "Every feature in every subscription. The first 14 days are free.",
  "cars": "Number of cars",
  "first": "First car",
  "next": "Each extra car",
  "perMonth": "PLN / month",
  "total": "Total per month",
  "pFirst": "[XX.XX]",
  "pNext": "[YY.YY]",
  "yearly": "Yearly billing: [Z]% less",
  "incl": [
    "Every feature and update",
    "Data export and API",
    "Cancel at any time",
    "Email support"
  ],
  "priceFoot": "Prices include VAT. Payments are handled by [payment provider].",
  "faqK": "FAQ",
  "faqT": "Frequently asked questions",
  "faq": [
    {
      "q": "Which cars are supported?",
      "a": "Tesla vehicles that support the Fleet API and fleet telemetry. The current list is in the documentation."
    },
    {
      "q": "Do I need to install anything?",
      "a": "No. Mileva runs in your browser on desktop, tablet and phone. No device is needed in the car."
    },
    {
      "q": "Will I get a VAT invoice?",
      "a": "Yes. [Payment provider] issues an invoice for every payment, including for companies."
    },
    {
      "q": "What if Tesla changes the rules for data access?",
      "a": "Mileva uses the API Tesla provides. If access is interrupted for more than 7 days, we refund a pro-rata part of your fee."
    },
    {
      "q": "How do I cancel?",
      "a": "In Settings, in one click. Your subscription runs until the end of the paid period."
    },
    {
      "q": "Where is my data?",
      "a": "On a server in the European Union. You can export it or delete your account with its history at any time. We erase the data immediately, and it leaves our backups within 14 days at the latest."
    }
  ],
  "ctaT": "Start building your Tesla's history",
  "ctaSub": "14 days free. No app to install.",
  "foot": [
    "Terms",
    "Privacy policy",
    "API docs",
    "Contact"
  ],
  "disc": "Mileva is an independent app and is not affiliated with or sponsored by Tesla, Inc. Tesla is a trademark of Tesla, Inc.",
  "copy": "© 2026 Mileva",
  "metaTitle": "Mileva – statistics and analytics for Tesla owners",
  "metaDesc": "Your Tesla's whole history in one place: drives, charging, costs and battery health. In your browser, with data in the EU. 14 days free.",
  "skip": "Skip to content",
  "langLabel": "Language",
  "menu": "Menu",
  "close": "Close",
  "footNav": "Footer",
  "legalDraft": "This document is being prepared. The full text will be published before sales start.",
  "back": "Back to the home page",
  "nfT": "Page not found",
  "nfD": "The address may have changed. Go back to Mileva's home page.",
  "altPanel": "Mileva dashboard in a browser: battery, range and charging",
  "altPhone": "Mileva in a phone browser",
  "altPil": [
    "Drive history in Mileva",
    "Idle battery drain in Mileva",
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
    "odo2": "19,320",
    "chg2": "108.6",
    "tabs": ["Dashboard", "Drives", "Battery", "Charging", "Analytics"]
  }
};

export default en;
