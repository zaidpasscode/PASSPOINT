# PASSPOINT

PASSPOINT is an independent digital-options trading platform prototype.

## Current stage
The first version is a **demo-only** responsive web application. It does not connect to a broker, send real orders, accept deposits, or process withdrawals. Demo balances and trade outcomes are simulated and must not be interpreted as live market results or evidence of profitability.

## Planned capabilities
- Responsive mobile and desktop trading dashboard
- Demo account and configurable expiry periods
- Market-data integration with feed freshness checks
- Strategy research, backtesting, and out-of-sample evaluation
- Risk controls, trade limits, and an emergency stop
- Broker execution adapter only where an official, authorized API is available
- Auditable order and account activity

## Development
The application will use React, TypeScript, and Vite. Run `npm install` then `npm run dev`.

## Safety
Digital options are high risk. No AI model can guarantee winning trades. Live trading must remain disabled until a legitimate broker integration, security review, risk controls, and legal/compliance checks are complete.

This repository is separate from the existing AI Forex project.
