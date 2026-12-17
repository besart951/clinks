// Generated from @clinks/domain/work-time.
const targetCases = [
  {
    "date": "2026-01-05",
    "targets": [],
    "off": false,
    "expected": 504
  },
  {
    "date": "2025-12-29",
    "targets": [
      {
        "validFrom": "2026-04-01",
        "weeklyTargetMinutes": 2016
      },
      {
        "validFrom": "2026-01-01",
        "weeklyTargetMinutes": 2400
      }
    ],
    "off": false,
    "expected": 480
  },
  {
    "date": "2026-04-01",
    "targets": [
      {
        "validFrom": "2026-04-01",
        "weeklyTargetMinutes": 2016
      },
      {
        "validFrom": "2026-01-01",
        "weeklyTargetMinutes": 2400
      }
    ],
    "off": false,
    "expected": 403
  },
  {
    "date": "2026-04-02",
    "targets": [
      {
        "validFrom": "2026-04-01",
        "weeklyTargetMinutes": 2016
      },
      {
        "validFrom": "2026-01-01",
        "weeklyTargetMinutes": 2400
      }
    ],
    "off": true,
    "expected": 0
  },
  {
    "date": "2026-04-04",
    "targets": [
      {
        "validFrom": "2026-04-01",
        "weeklyTargetMinutes": 2016
      },
      {
        "validFrom": "2026-01-01",
        "weeklyTargetMinutes": 2400
      }
    ],
    "off": false,
    "expected": 0
  }
];
