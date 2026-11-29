# Honest comparison — this site vs ChatGPT Sites

Research date: 2026-11-29. Sources are official OpenAI and GitHub docs unless labelled.

## Where this static site genuinely beats a ChatGPT Site

- **No sign-in to view.** A public Pages URL is readable by anyone. A private ChatGPT Site requires the visitor to sign in with an invited ChatGPT account. [OpenAI sharing](https://learn.chatgpt.com/docs/sites/publishing-and-sharing)
- **No metering.** Pages is free for public repos; Actions are free for public repos and Pages. ChatGPT Sites bills build/edit against Codex usage and, from 2027-02-01, hosting above allowance; custom domains cost credits/month. [Sites cost](https://learn.chatgpt.com/docs/sites/usage-and-cost) · [GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
- **Domain control and TLS.** Apex/www/subdomains, automatic Let's Encrypt TLS, Enforce HTTPS, domain verification. Sites only attaches a domain you already own and did not support it in Enterprise at launch. [GitHub domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages) · [Sites domains](https://learn.chatgpt.com/docs/sites/managing-a-site)
- **Auditable history.** Git diffs, blame, branches, tags, revert and PR review. Sites has saved versions and deploy versions, but restoring restores code, not database or uploaded files. [Sites versions](https://learn.chatgpt.com/docs/sites/managing-a-site)
- **Fresh public data.** A static page can fetch a public API at visit time (CORS permitting); OpenAI Academy states Sites cannot connect directly to live data today. [Academy](https://openai.com/academy/chatgpt-sites/)
- **Full source portability.** The whole site is 7 plain files with zero external requests; no OpenAI hosting licence or "powered by ChatGPT" attribution. [Sites Terms](https://openai.com/policies/chatgpt-sites-terms/)

## Where it cannot match, and does not pretend to

- **Database / uploads.** Sites offers D1 up to 10 GB per site and R2 with no fixed limit. This site has only browser localStorage for one synthetic record. [Sites data](https://learn.chatgpt.com/docs/sites/data-and-connections)
- **Server code and identity.** Sites supports HTTP/HTTPS/WebSockets, Sign in with ChatGPT, identity headers, and Enterprise tunnels to private services. Pages serves static files only and has no server-side languages. [Sites data](https://learn.chatgpt.com/docs/sites/data-and-connections) · [Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
- **Per-visitor connectors and named invitations.** Sites can use each visitor's connected apps with their own permissions; external viewers are invited by name/email. GitHub Pages has no equivalent at the hosting layer for non-Enterprise accounts.
- **Built-in analytics.** Sites has automatic unique-visitor and page-view reporting. GitHub Traffic is repo-level, 14-day only. [Sites analytics](https://learn.chatgpt.com/docs/sites/managing-a-site) · [Traffic](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-traffic-to-a-repository)
- **In-chat editing loop.** ChatGPT Sites can be edited by describing the change in chat. This repo is edited in an editor or by an assistant and published by git push.

## Bright line both platforms share

Neither is a place for payment-card data, PHI, or a bespoke checkout. Sites permits e-commerce only through a third-party processor; GitHub says Pages is not intended for online business or sensitive transactions. [Sites Terms](https://openai.com/policies/chatgpt-sites-terms/) · [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## Conclusion

This is not better than a ChatGPT Site in every way. It is better for a public, read-only, auditable record with no login and no bill; it is worse wherever the product needs shared state, identity, or server logic. Claiming otherwise would be unsupported.
