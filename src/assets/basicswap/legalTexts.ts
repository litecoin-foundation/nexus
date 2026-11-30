// The drafts coreswaps-qt shows, shown here as plain text
export const TERMS_TEXT = `# CoreSwaps Terms and Conditions

Last updated: \\[Date\\]. Version \\[1.0\\].

These Terms and Conditions are a binding agreement between you and \\[Company\\] S.A., the Panama company that runs CoreSwaps. Please read them before you use CoreSwaps. You accept them when you tick the box on the first-run screen, and by using CoreSwaps after that.

The short version: CoreSwaps is software that lets you swap coins directly with another person on the BasicSwap network. It's run by \\[Company\\] S.A., a company in Panama. We never hold your coins or your keys, we can't reverse a swap, and we can't recover a lost backup. CoreSwaps isn't available in Panama, Canada, the United States, the European Union, the European Economic Area, the United Kingdom, or the other places listed in section 4. The binding version is the full text below.

## 1. About these Terms

**1.1 Who we are.** CoreSwaps is operated by \\[Company\\] S.A., a sociedad anónima incorporated under the laws of the Republic of Panama and entered in the Public Registry of Panama under folio number \\[number\\], with its registered office at \\[Address\\], Panama City, Republic of Panama. In these Terms, "we", "us" and "our" mean \\[Company\\] S.A., and "you" means the person using CoreSwaps.

**1.2 What these Terms cover.** These Terms apply to every way you use CoreSwaps: the browser extension, the web app at coreswaps.com, swaps built into partner wallets, our website, and any support we give you. Together we call these the "Service".

**1.3 Other documents.** Our Privacy Policy explains what data we handle and why. Our Disclaimer sets out the risks of using the Service. Our Fees page shows the current Service Fee with worked examples. Each forms part of these Terms. If any of them conflicts with these Terms, these Terms govern.

**1.4 If you use CoreSwaps for a business.** If you accept these Terms for a company or other organization, you confirm that you have authority to bind it, and "you" includes that organization.

## 2. Definitions

| Term | Meaning |
| --- | --- |
| App | The CoreSwaps browser extension, the web app, or the swap screens inside a Partner Wallet that use the Service, whatever name they show. |
| Backup | The encrypted backup file the App asks you to save, which holds the keys to your swap wallet. |
| Passphrase | The passphrase you choose to encrypt your wallet and Backup. We never receive it. |
| Digital Asset | A coin the Service supports, such as Bitcoin (BTC), Litecoin (LTC), Monero (XMR) or Particl (PART). |
| Swap | An exchange of one Digital Asset for another between you and a Counterparty, settled directly on the two blockchains. |
| Counterparty | The independent person or business whose offer you take. Counterparties are also called makers. |
| Lock Transaction | The on-chain transaction that locks the Digital Asset you send into the Swap. |
| Refund Window | The period, set by timelocks in the Swap, during which you can take back a locked Digital Asset if the Swap doesn't complete. |
| Service Fee | Our fee for the Service, described in section 8. |
| Network Fee | The fee paid to miners or validators of a blockchain to process a transaction. It never goes to us. |
| Relay | The messaging relay we run. Its only job is to carry messages between the App, Counterparties and blockchain nodes. The content of swap messages is end-to-end encrypted on your device before it reaches the Relay, so we can't read it. The Relay does see your IP address, the address that funds your Swap and the address you receive at. It needs those addresses for the proof of funds and the transaction that pays you, and it checks them against sanctions lists. The Relay never holds Digital Assets or keys, and it can't change, start or stop a Swap. |
| Partner Wallet | A third-party wallet app that offers swaps through the Service, such as Litecoin Nexus Wallet or Cake Wallet. |
| Restricted Jurisdiction | A country or region listed in section 4. |
| Sanctioned Person | A person or entity named on, owned or controlled by someone named on, or acting for someone named on a sanctions list described in section 9. |

## 3. Who can use CoreSwaps

You may use the Service only if all of the following are true:

1. You are at least 18 years old and old enough to enter a binding contract where you live.
2. You are not located in, ordinarily resident in, or a citizen of a Restricted Jurisdiction, and you aren't using the Service for anyone who is.
3. You are not a Sanctioned Person, and you aren't acting for, or sending Digital Assets to or from, a Sanctioned Person.
4. You have not previously been blocked from the Service.
5. Your use of the Service is lawful where you are.

You must not use a VPN, proxy, Tor or any other method to hide that you are in a Restricted Jurisdiction or to get around a block we have put in place. We may refuse, block or end your use of the Service at any time if we believe any of these conditions isn't met.

## 4. Restricted Jurisdictions

CoreSwaps is not offered in, and must not be used from, the following places:

- Canada
- The United States of America, including its territories
- Every member state of the European Union
- Iceland, Liechtenstein and Norway, as members of the European Economic Area
- The United Kingdom
- Panama
- Russia and Belarus
- North Korea, Iran, Syria, Myanmar and Cuba
- China, Algeria, Nepal, Bangladesh, Egypt, Qatar, Iraq and Afghanistan
- The Crimea region and the so-called Donetsk and Luhansk regions of Ukraine
- Any other country or region subject to comprehensive sanctions by the United Nations Security Council, the United States, the European Union, the United Kingdom or Canada

We may add places to this list at any time, and the current list is always on coreswaps.com/restricted. If you move to a Restricted Jurisdiction, you must stop using the Service. You can still recover any Digital Asset locked in an open Swap by following section 7.6.

## 5. What the Service is, and what it isn't

**5.1 Software, not an exchange.** CoreSwaps is non-custodial software. The offers it shows come from the distributed order book of the BasicSwap network, a decentralized peer-to-peer network that no one controls, including us. Counterparties, acting as makers, create and publish those offers themselves. We don't create, price or change any offer. When you take an offer as the taker, we connect you to the maker and pass the messages needed to complete the Swap between your device and the decentralized network. The App builds the Swap transactions on your device and asks you to approve each step, and the Swap itself settles on the two blockchains.

**5.2 We never hold your Digital Assets.** At no point do we receive, hold, control or have the technical ability to move the Digital Assets you swap. We don't hold your keys or your Passphrase, and we can't freeze, redirect, cancel or reverse a Swap.

**5.3 We are not a party to your Swap.** Each Swap is between you and a Counterparty. We don't buy from you or sell to you, we don't trade against you with our own funds, and we don't set the price of any offer. We aren't an exchange, broker, dealer, market maker, custodian, money transmitter, payment service provider or bank.

**5.4 No fiat currency.** The Service handles only Digital Assets. It doesn't accept, hold or pay out government-issued currency.

**5.5 No accounts.** The Service has no user accounts. We don't ask for your name, email address or identity documents to use it.

**5.6 No advice.** Nothing in the Service is investment, financial, legal or tax advice, and we don't recommend any Digital Asset, offer or Swap. We have no fiduciary duty to you. Section 3 of our Disclaimer says more.

**5.7 Built on BasicSwap.** The Service connects to the BasicSwap network and uses the open-source BasicSwap protocol, which is published under the MIT licence. CoreSwaps is a separate, independent service. A Partner Wallet may show the Service only under the BasicSwap name, and the Service is still run by us under these Terms. The BasicSwap open-source project and its contributors are not parties to these Terms, and they don't operate or support the Service.

**5.8 Our relationships.** We have integration agreements with Partner Wallets. We don't trade against you, don't run offers with our own funds, and don't share the Service Fee with Counterparties. If that changes, we'll update these Terms first.

**5.9 Modified copies.** These Terms cover only the App as we publish it through the sources in section 16. Anyone who runs a modified copy of the App or the BasicSwap software is responsible for their own terms and their own compliance.

## 6. Your wallet, keys and Backup

**6.1 Keys stay on your device.** The App creates the keys for your swap wallet on your own device and keeps them in the extension's local storage, your browser's storage or the Partner Wallet's storage, encrypted with your Passphrase. They are never sent to us.

**6.2 Your Backup is the only copy.** Before your first Swap, the App asks you to save a Backup and to remember your Passphrase. If you lose both your device data and your Backup, or forget your Passphrase, the Digital Assets in your swap wallet and in any open Swap may, depending on the circumstances, be lost for good. A Partner Wallet may keep its own backup of your keys, but we can't know whether it does. We can't recover them for you.

**6.3 Browser storage can be erased.** Clearing your browser data, uninstalling the extension, using a private window or resetting your device can delete the wallet stored in your browser. Keep your Backup somewhere safe and separate from that device.

**6.4 Keeping your device safe.** You are responsible for the security of your device, browser, operating system and Passphrase. Malware, a compromised browser extension or someone with access to your device may be able to steal your Digital Assets.

**6.5 Partner Wallets.** When you swap inside a Partner Wallet, that wallet holds your keys under its own terms. Your relationship with the Partner Wallet is covered in section 12.

## 7. How a Swap works

**7.1 Offers.** The App shows offers from Counterparties who aren't connected to us. An offer states the two Digital Assets, the amounts and the rate. We don't check, guarantee or endorse any offer or Counterparty. Any market price the App shows for reference comes from third parties and may be wrong or out of date.

**7.2 Confirming a Swap.** Before a Swap starts, the App shows you the amounts, the rate, the Service Fee, an estimate of the Network Fees, the receiving address, and the Refund Window. By confirming, you instruct the App to start the Swap on those terms. Check every detail. A quote is valid only for the time the App shows, and the Counterparty can withdraw it before you confirm.

**7.3 Steps of a Swap.** In a typical Swap, you lock your Digital Asset on its blockchain, the Counterparty locks theirs, and each side then claims what it's owed. The cryptography ties the two sides together, so that either both claims succeed or each side takes back what it locked.

**7.4 Swaps can't be cancelled once locked.** After your Lock Transaction is broadcast, you can't cancel the Swap or change its terms. It will either complete or, if it doesn't, enter the refund process in section 7.6.

**7.5 Stay online until it's done.** A Swap needs the App to be open and online at certain points, which can take from tens of minutes to several hours depending on block times and congestion. On the web app, keep the CoreSwaps tab open until the Swap is done. With the extension, keep your browser running, and your computer awake and online. On a phone, background limits, especially on iOS, can pause the App. Open it regularly until the Swap shows as complete or refunded.

**7.6 Refunds and the Refund Window.** If a Swap doesn't complete, the Digital Asset you locked can be returned to you only after its timelock passes, and only if the App, or you using your Backup, broadcasts the refund within the Refund Window. The App shows when the Refund Window opens and closes for each Swap. \\[Typically it opens about \\[X\\] hours after you lock and stays open for about \\[Y\\] hours. Confirm the figures with the developers.\\] If you stay offline past the Refund Window, the protocol may let the Counterparty claim the Digital Asset you locked, and it can be lost. We can't refund a Swap for you.

**7.7 Confirmations and timing.** The Swap completes only when the blockchains confirm its transactions. We don't control block times, Network Fees, congestion or chain reorganizations, and we give no guarantee of how long a Swap will take.

**7.8 Wrong addresses.** Digital Assets sent to a wrong, mistyped or unsupported address are usually lost. The App checks address formats where it can, but you are responsible for every address you enter.

## 8. Fees

**8.1 Service Fee.** We charge a Service Fee of \\[Fee\\]% of the amount of the Digital Asset you send in each Swap. The App shows the Service Fee as an amount and a percentage on the confirmation screen before you confirm, and our Fees page has worked examples.

**8.2 How it's paid.** The Service Fee is paid as a separate output of your own Lock Transaction, to an address we control. It's paid when your Lock Transaction is broadcast.

**8.3 Fees are final and charged per Swap.** The Service Fee is a fee for access to the Service, not a fee for a successful Swap. It's charged on every Swap once your Lock Transaction is broadcast, whether the Swap then completes, refunds or fails for any reason, including a Counterparty not locking its side. It's spent on-chain at that point. All fees are final, and we don't give refunds or credits.

**8.4 Network Fees.** You also pay the Network Fees for your own transactions, including the Lock Transaction, your claim and any refund. Network Fees go to the blockchain's miners or validators, never to us, and they change with network demand.

**8.5 Counterparty pricing and Partner Wallet fees.** The rate you receive is set by the Counterparty's offer. A Partner Wallet may add a fee of its own, which it shows separately and keeps.

**8.6 Fee changes.** We may change the Service Fee at any time. A change applies only to Swaps confirmed after it takes effect, and the confirmation screen always shows the fee that applies.

**8.7 Taxes.** The Service Fee doesn't include any tax you may owe on your Swaps. Section 10 covers taxes.

## 9. Sanctions and compliance

**9.1 Sanctions lists.** We comply with the sanctions and anti-money-laundering laws of the Republic of Panama that apply to us, including the sanctions lists of the United Nations Security Council, which Panama applies. We also screen against lists published by the United States Office of Foreign Assets Control (OFAC), the European Union, the United Kingdom and Canada, even where those laws don't apply to us directly.

**9.2 Address screening.** Before a Swap starts, the Relay checks the addresses involved on transparent blockchains, such as Bitcoin and Litecoin, against those lists. If an address matches, or is linked to a Sanctioned Person, the Relay refuses to carry messages to and from your device.

**9.3 Location blocking.** We block access from Restricted Jurisdictions using the network location of your connection. A block isn't a judgment about you, and it may sometimes catch people who are eligible.

**9.4 What we may do.** We may refuse to show you offers, refuse to relay a Swap, or end your use of the Service if we believe it would break sanctions or other laws, or these Terms. We may share information with authorities where the law requires it, as described in our Privacy Policy.

## 10. Your responsibilities

When you use the Service, you agree that:

1. You own the Digital Assets you swap, or are allowed to swap them, and they don't come from or fund any illegal activity. You control the addresses you send from and receive to, and you swap for yourself, not as a service for others.
2. You will check every Swap's details, addresses and Refund Window before you confirm.
3. You will keep your Backup and Passphrase safe and private.
4. You will keep the App updated and install it only from our official sources listed in section 16.
5. You are responsible for working out, reporting and paying any taxes on your Swaps. We don't give tax forms or report your Swaps to tax authorities, except where the law requires us to.
6. You will follow all laws that apply to you, including where you live and where you use the Service.

## 11. Prohibited use

You must not use the Service, or help anyone else use it, to:

1. Break any law or regulation, including sanctions, anti-money-laundering and anti-terrorist-financing laws.
2. Send or receive Digital Assets that come from crime, fraud, theft, ransomware, scams, darknet markets or any other illegal source.
3. Deal with a Sanctioned Person or anyone in a Restricted Jurisdiction.
4. Hide your location to get around a block, or use the Service for someone who couldn't use it themselves.
5. Attack, overload, probe or interfere with the Relay, the App, other users or Counterparties, including by spam, denial-of-service attacks or sending malformed messages.
6. Reverse engineer, decompile or copy the App beyond what its licences allow, or remove any notice in it.
7. Copy, frame or imitate CoreSwaps, our website or our brand, including through fake apps, phishing sites or look-alike domains.
8. Use bots, scrapers or automated scripts against the Service, except through an API we have given you access to.
9. Take offers you don't intend to complete, deliberately abandon Swaps, or flood Counterparties with requests to tie up their offers.
10. Infringe anyone's intellectual property or privacy.

## 12. Partner Wallets and integrations

**12.1 Swaps inside other apps.** Some wallets and services build the Service into their own apps. They may show it only under the BasicSwap name, which is the network the offers come from, without naming CoreSwaps. Whatever name the swap screens show, the swaps in them are run by us and these Terms apply. Before your first Swap, the app tells you that the swaps are provided by CoreSwaps and asks you to accept these Terms.

**12.2 Their terms also apply.** The Partner Wallet's own terms and privacy policy cover the rest of that app, including how it stores your keys. We don't control Partner Wallets and aren't responsible for their apps, fees, security or support.

**12.3 Who to contact.** For a problem with the App or the swap screens in a Partner Wallet, contact us at the address in section 26. We can help you understand what happened, but we can't change, reverse or recover a Swap. For anything else about the Partner Wallet, contact the Partner Wallet.

**12.4 What Partner Wallets agree to.** Partner Wallets agree with us to show, before your first Swap, that the swaps are provided by CoreSwaps, along with these Terms and our Privacy Policy. They also agree to show our Service Fee separately from any fee of their own, and to keep our location blocks in place. We aren't liable if a Partner Wallet doesn't do these things.

## 13. Third-party services and networks

The Service relies on things we don't control, including the blockchains themselves, public Electrum and Monero nodes, peer-to-peer messaging networks, hosting providers, browser extension stores and app stores. They may fail, change, censor transactions or be attacked. We aren't responsible for them, and your use of them may be subject to their own terms. Links to third-party websites are for convenience, and we don't endorse what's on them.

## 14. Availability, changes and new features

**14.1 No guaranteed uptime.** We try to keep the Service running, but it may be slow, interrupted or unavailable at times, for maintenance, attacks, outages at our providers or reasons outside our control.

**14.2 Changes to the Service.** We may add, change or remove features, supported Digital Assets, Partner Wallets or Counterparties, or set limits on Swap sizes, at any time.

**14.3 Early and beta features.** Some features or Digital Assets may be marked as beta or early access. They may have more bugs, and we may change or withdraw them without notice. During our staged launch, we may limit who can use the Service and how much each Swap can be.

**14.4 Forks and airdrops.** If a supported blockchain splits into two chains, or new tokens are issued to holders, we decide whether and how to support the new chain or tokens. We have no duty to support them or to help you claim them.

**14.5 If we close the Service.** If we decide to shut the Service down, we will give at least \\[30\\] days' notice in the App and on coreswaps.com where we reasonably can. Until then, we'll try to keep the parts of the Service needed to complete or refund open Swaps running.

## 15. Software licence and intellectual property

**15.1 Your licence.** We give you a personal, non-exclusive, non-transferable, revocable licence to install and use the App for your own swaps, under these Terms. The App is licensed, not sold.

**15.2 Open-source parts.** The App includes open-source software, including BasicSwap, under licences such as MIT. Those licences govern those parts and come first if they conflict with this section. You can see them in the App under About, then Licences.

**15.3 Our marks and content.** The CoreSwaps name, logo and the design and content of our website and App belong to us or our licensors. You may not use them without our written permission, except to refer to the Service accurately.

**15.4 Other marks.** BasicSwap, Bitcoin, Litecoin, Monero, Particl, and the names of Partner Wallets belong to their respective owners. We use them only to describe compatibility, and their use doesn't mean those owners endorse us.

**15.5 Feedback.** If you send us ideas or suggestions, we may use them freely, without paying you or crediting you.

## 16. Official sources and updates

**16.1 Get the App only from us.** The only official sources for CoreSwaps are coreswaps.com, our listing in the \\[Chrome Web Store / Firefox Add-ons\\], and the Partner Wallets named on our website. Fake copies of crypto apps are common, and a fake can steal everything in it.

**16.2 Updates.** We release updates to fix bugs, improve security and support changes to the protocol or the blockchains. Your browser or Partner Wallet may install updates automatically. Older versions may stop working with the Relay or with Counterparties, and you should keep the App up to date.

**16.3 We never contact you first.** We will never ask for your Passphrase, your Backup or your recovery words, and we will never ask you to send us coins. Anyone who does isn't us.

## 17. Risks

Using the Service and Digital Assets carries serious risks, and you could lose all the Digital Assets you swap. The main risks are listed here and explained in our Disclaimer:

- Swaps can't be reversed once locked.
- Lost Backups, Passphrases or device data mean lost Digital Assets.
- Staying offline past the Refund Window can mean losing the Digital Asset you locked.
- Software, including the App, the BasicSwap protocol and the blockchains, can contain bugs.
- Prices of Digital Assets can move sharply, including during a Swap.
- Blockchains can reorganize, become congested or charge high Network Fees.
- Counterparties may withdraw offers or fail to complete Swaps.
- Laws on Digital Assets change and may restrict or tax what you do.
- On-chain data is public and permanent, and privacy depends on how you use your Digital Assets.

By using the Service, you confirm that you understand how atomic swaps, timelocks and self-custody work, that you have read these risks and our Disclaimer, and that you accept them. You use the Service at your own risk.

## 18. Disclaimer of warranties

To the fullest extent the law allows, the Service is provided "as is" and "as available", without warranties of any kind. We disclaim all warranties and conditions, whether express, implied or statutory, including merchantability, fitness for a particular purpose, title, non-infringement, accuracy, and that the Service will be uninterrupted, secure or error-free. We don't warrant any offer, rate, Counterparty, Partner Wallet, blockchain or third-party service. Some places don't allow these exclusions, so some of them may not apply to you.

## 19. Limitation of liability

**19.1 Excluded losses.** To the fullest extent the law allows, we, our shareholders, affiliates, directors, officers, employees, contractors, agents and service providers, and the contributors to the BasicSwap open-source project (together, the "Protected Parties") aren't liable for any indirect, incidental, special, consequential, exemplary or punitive damages, or for any loss of profits, revenue, data, goodwill or Digital Assets, arising from or related to the Service or these Terms, however caused and even if we were told they were possible.

**19.2 Specific losses we aren't liable for.** Without limiting section 19.1, the Protected Parties aren't liable for losses caused by: your lost or stolen Backup, Passphrase or device; a Swap you confirmed; a Swap that didn't complete; staying offline past the Refund Window; a wrong address; a Counterparty's or Partner Wallet's actions; bugs, errors or vulnerabilities in the App, the Relay, the BasicSwap protocol or any other software; blockchain or network failures, forks or reorganizations; malware or phishing; changes in law; or anything outside our reasonable control.

**19.3 Cap on liability.** To the fullest extent the law allows, the total liability of all Protected Parties together, for all claims arising from or related to the Service or these Terms, is limited to the greater of the Service Fees you paid in the 12 months before the claim arose and USD 100.

**19.4 Release.** To the fullest extent the law allows, you release the Protected Parties from all claims, known or unknown, arising from a dispute with a Counterparty, a Partner Wallet or another user, or from anything a blockchain, node or network does or fails to do.

**19.5 Where the law limits this.** Nothing in these Terms limits liability that the law doesn't allow to be limited, such as liability for fraud, wilful misconduct or gross negligence, or for death or personal injury.

**19.6 No compensation scheme.** We don't offer insurance, compensation or reimbursement for lost Digital Assets. Digital Assets you swap aren't covered by deposit insurance or any investor protection scheme.

## 20. Indemnity

You agree to defend, indemnify and hold harmless \\[Company\\] S.A. and the other Protected Parties against any claims, losses, liabilities, damages, costs and expenses, including reasonable legal fees, arising from your use of the Service, your breach of these Terms, your breach of any law, or your infringement of anyone else's rights.

## 21. Suspension and termination

**21.1 You can stop at any time.** You can stop using the Service whenever you like by uninstalling the App. Finish or refund any open Swap first, and keep your Backup.

**21.2 We can suspend or end your use.** We may block, suspend or end your access to the Service, with or without notice, if we believe you have broken these Terms or the law, if you appear to be in a Restricted Jurisdiction or to be a Sanctioned Person, if a court or authority requires it, or if continuing would expose us or others to legal, security or reputational risk.

**21.3 Your Digital Assets stay yours.** Ending your access doesn't give us any of your Digital Assets. Anything in your swap wallet stays under your keys, and a locked Digital Asset can still be refunded under section 7.6.

**21.4 What survives.** Sections 6, 8.3, 10, 11, 15, and 17 to 25 continue to apply after your use of the Service ends.

## 22. Disputes and governing law

**22.1 Written notice first.** Before you start an arbitration or any other proceeding against a Protected Party, you must send written notice to legal@coreswaps.com describing the problem and what you want. We'll try to resolve it with you within 60 days of receiving it. You can't start proceedings until those 60 days have passed, and a claim started without notice can be dismissed for that reason alone.

**22.2 Governing law.** These Terms, and any dispute arising from them or from the Service, are governed by the laws of the Republic of Panama, without regard to conflict-of-law rules.

**22.3 Arbitration.** Any dispute that isn't resolved under section 22.1 will be finally settled by binding arbitration under the rules of the Centro de Conciliación y Arbitraje de Panamá (CeCAP). The seat of arbitration is Panama City, there will be one arbitrator, and the arbitration will be held in English, by video where the arbitrator allows. The award is final and can be enforced by any court with jurisdiction. To the extent the law allows, the arbitrator will order the party that loses to pay the other party's arbitration fees and reasonable legal costs. Either of us may still ask a court for urgent interim relief while the arbitration is pending. The arbitrator, not a court, decides any question about whether this section applies to a dispute and whether it is valid or enforceable. The arbitration and everything filed or said in it are confidential, except as needed to enforce the award.

**22.4 Individual claims only.** To the extent the law allows, you may bring claims against us only in your own name, and not as a plaintiff or class member in any class, collective or representative action or arbitration. If this waiver is found unenforceable for a claim, that claim can't go ahead as a class, collective or representative arbitration, and only the courts of Panama City may hear it in that form.

**22.5 Time limit.** To the extent the law allows, any claim related to the Service must be started within one year after the facts giving rise to it occurred.

**22.6 Mandatory local law.** If the law where you live gives you rights that these Terms can't override, those rights still apply.

## 23. Changes to these Terms

We may update these Terms from time to time. We'll change the date and version at the top, and post the new version on coreswaps.com/terms. For a material change, we'll tell you in the App and ask you to accept the new Terms before your next Swap. Changes don't apply to a Swap you confirmed before they took effect. If you don't agree to a change, stop using the Service.

## 24. Assignment

You may not transfer your rights or obligations under these Terms. We may transfer or assign them, in whole or in part, without your consent, to an affiliate or to any company that takes over the Service or our business, including through a reorganization, merger, sale or transfer of assets. These Terms will then continue between you and that company, and we'll tell you about it in the App or on our website.

## 25. General terms

**25.1 Entire agreement.** These Terms, with the documents listed in section 1.3, are the whole agreement between you and us about the Service and replace any earlier understanding.

**25.2 Severability.** If a court finds any part of these Terms invalid or unenforceable, that part is limited or removed only as much as needed, and the rest stays in effect.

**25.3 No waiver.** If we don't enforce a right under these Terms, we haven't given it up.

**25.4 Force majeure.** We aren't responsible for any delay or failure caused by events outside our reasonable control, including blockchain failures, attacks, outages, natural disasters, war, government action or changes in law.

**25.5 Our relationship.** Nothing in these Terms creates a partnership, joint venture, agency, employment or fiduciary relationship between you and us.

**25.6 No third-party rights.** Only you and we have rights under these Terms, except that every Protected Party named in section 19.1, including the contributors to the BasicSwap open-source project, may rely on sections 18 to 20 and section 22.

**25.7 Electronic communications.** You agree that we can give you notices and agreements electronically, in the App or on our website, and that these meet any requirement for them to be in writing.

**25.8 Language.** These Terms are written in English. If we provide a translation, including a Spanish translation for use in Panama, the English version governs where they differ, to the extent the law allows.

**25.9 Headings.** Headings and the short version at the top are for convenience only and don't change the meaning of these Terms.

## 26. Contact

| For | Contact |
| --- | --- |
| App problems and general support | support@coreswaps.com |
| Legal notices and disputes | legal@coreswaps.com |
| Privacy questions | privacy@coreswaps.com |
| Security reports | security@coreswaps.com, or see coreswaps.com/.well-known/security.txt |
| Post | \\[Company\\] S.A., \\[Address\\], Panama City, Republic of Panama |
`;

export const PRIVACY_TEXT = `# CoreSwaps Privacy Policy

Last updated: \\[Date\\]. Version \\[1.0\\].

We collect as little as we can: no accounts, no names, no identity checks, no analytics and no cookies. The few things we do handle, mainly IP addresses in short-lived server logs, are listed below with how long we keep them. This policy forms part of our Terms and Conditions, and capitalized words have the meanings given there.

## 1. Who we are and what this covers

\\[Company\\] S.A. ("we", "us"), a company incorporated in the Republic of Panama, runs CoreSwaps and is the controller of the personal information described here under Panama's Law 81 of 2019 on personal data protection. Our registered office is at \\[Address\\], Panama City, Republic of Panama, and you can reach our Privacy Officer at privacy@coreswaps.com.

This policy covers the CoreSwaps browser extension, the web app, the swap screens inside Partner Wallets that use the Service whatever name they show, our Relay, our website at coreswaps.com, and support you get from us. It doesn't cover Partner Wallets' own apps, blockchain explorers or any other third-party service, which have their own policies.

## 2. What we handle, why, and for how long

| What | When | Why | How long we keep it |
| --- | --- | --- | --- |
| IP address, time, App version and type of request | Each time the App or your browser connects to the Relay or our website | Running the Service, stopping abuse and attacks, fixing faults | 7 days in server logs, then deleted |
| Approximate country, worked out from your IP address | Each connection | Blocking Restricted Jurisdictions, and counting Swaps and Service Fees by country | Not stored with your IP address or any Swap. The lookup runs on our own server. We keep daily counts of blocked requests by country, and monthly totals of Swaps and Service Fees by country, with no IP addresses or transaction IDs. The totals are kept 5 years |
| Swap messages: offers, bids and the protocol messages a Swap needs | During a Swap | Passing them between the App and the Counterparty | Not logged. Held in memory only as long as needed to deliver them |
| Blockchain requests from the App, which can include your swap wallet's addresses and transactions | While the App is open | Forwarding them to Electrum and Monero nodes so the App can see the blockchains | Not logged. Passed through in memory only |
| The address that funds your Swap and the address you receive at | Before and during a Swap | Building the proof of funds and the transaction that pays you, and sanctions screening | Held in memory during the Swap, then discarded. Not stored if there's no sanctions match. A match is kept for 5 years with the date and the list it matched |
| Service Fee records: transaction ID and output number, Digital Asset, fee amount and rate, its US dollar value, date, and the Partner Wallet or app the Swap came through | When a Lock Transaction pays the Service Fee | Accounting, tax and settling with Partner Wallets | 5 years after the end of the tax year, as Panamanian accounting law requires |
| Support messages: your email address, what you write, and anything you attach, such as transaction IDs | When you contact us | Answering you | 12 months after your request is closed |
| Legal requests, disputes and security reports, with the related correspondence | When we receive them | Meeting legal duties and defending claims | 6 years |

We don't combine these records with each other or with outside data to build a profile of you.

We keep information longer than the periods above only when a law or a valid legal order requires it, or when we need it to establish or defend a legal claim, and only for as long as that lasts.

## 3. What we don't collect

- Your name, phone number, postal address, date of birth or identity documents. There are no accounts and no KYC.
- Your email address, unless you write to us.
- Your keys, Passphrase, Backup or recovery words. They never leave your device.
- Your wallet balances or swap history. These stay on your device.
- Analytics, telemetry, tracking pixels, advertising identifiers or device fingerprints. The App and our website use no analytics or advertising tools.
- Cookies. Our website sets none. It may store a display setting, such as light or dark theme, in your own browser, where we can't read it.

**Kept only on your device.** The App stores your encrypted wallet, your swap history, your settings and the version of these Terms you accepted in the extension's local storage, your browser's storage or the Partner Wallet's storage. We have no access to that data, and deleting the App or clearing your browser data removes it.

## 4. Our legal basis

We handle personal information under Panama's Law 81 of 2019 on personal data protection and its regulations. You consent to the uses in section 2 when you accept our Terms on the first-run screen and when you contact us. We also handle information where the law requires it, such as keeping accounting records, screening for sanctions and responding to valid legal orders. Where the law where you live calls for a different basis, we rely on our legitimate interest in running a secure, lawful service, or on our legal obligations.

## 5. Blockchains are public

Transactions on blockchains such as Bitcoin and Litecoin are public and permanent. Anyone can see them, including the Service Fee output in your Lock Transaction, and no one can delete them, including us. Monero hides addresses and amounts, but the other side of a Swap may be on a transparent chain. Our records of Service Fee payments hold what is already public on-chain, plus the fee's US dollar value and the Partner Wallet or app the Swap came through.

## 6. Who we share information with

We never sell or rent personal information, and we don't share it for advertising. We share it only as follows:

- **Service providers** who host our servers and handle our email, under contracts that limit them to providing that service: \\[hosting provider, country\\] and \\[email provider, country\\].
- **Sanctions screening.** We check addresses against published sanctions lists, such as OFAC's, that we download to our own servers and refresh daily. We don't send any address to an outside screening service.
- **Authorities, when the law requires it.** We disclose information only in response to a valid court order, warrant or other legal requirement that binds us, and only what it requires. Where the law allows, we tell you first.
- **Protecting people and the Service.** We may share information when we believe it's needed to stop fraud, an attack on the Service, or a threat to someone's safety.
- **A successor.** If our business or the Service is reorganized, sold or transferred to another company, the information in section 2 may move to that company, which must keep protecting it as this policy describes.
- **Partner Wallets** receive no personal information from us. We may give them totals of Swaps made through their app, with nothing that identifies anyone.

## 7. Where your information is kept

Our Relay and website run on servers in \\[country\\]. Our company is in Panama, and our service providers may be in other countries. When we move personal information outside Panama, we do it with the consent you give when you accept our Terms, and only to providers bound to protect it at least as well as this policy does. Information stored in another country is subject to that country's laws, and its authorities may be able to access it.

## 8. How we protect it

We encrypt connections to the Relay and our website, limit access to logs to the people who need it, delete logs on the schedule in section 2, and keep no copies in backups for longer than those periods. No system is completely secure. If a security breach affects personal information we hold, we will report it to Panama's Autoridad Nacional de Transparencia y Acceso a la Información (ANTAI) and notify the people affected, as Panamanian law requires. Since we usually have no contact details for users, we may do this through the App and our website.

## 9. Your rights

You can ask us to:

1. Tell you what personal information we hold about you and give you a copy.
2. Correct information that's wrong.
3. Delete information we don't have to keep by law.
4. Stop using your information for a particular purpose, where the law gives you that right.
5. Give you the information you provided to us in a structured, commonly used format.
6. Withdraw your consent. You can do this by uninstalling the App and asking us to delete your support messages. Some features can't work without the information in section 2.

To make a request, email privacy@coreswaps.com. We answer within 10 business days, and correct wrong information within 5 business days, as Panamanian law requires. Because we don't have accounts, we may need details such as the IP address you used and the dates, or a transaction ID, to find any records about you, and we'll ask only for what we need to do that. Requests are free. We release records only when you show they relate to you, for example by signing a message with the address involved, and we may refuse a request we can't verify.

If you're unhappy with our answer, you can complain to Panama's [Autoridad Nacional de Transparencia y Acceso a la Información](https://www.antai.gob.pa/) (ANTAI), or to the privacy authority where you live.

## 10. Automated decisions

Two checks run automatically, without a person looking at them. The Relay blocks connections from Restricted Jurisdictions, based on the country worked out from your IP address, and it refuses to carry a Swap when an address matches a sanctions list. Either check can stop you from using the Service. If you think a block is wrong, write to privacy@coreswaps.com and a person will review it. A review can't lift a block the law requires us to keep.

## 11. Children

The Service is only for people 18 and over. We don't knowingly handle information about anyone under 18. If you believe a child has contacted us, tell us and we'll delete it.

## 12. Do Not Track

We don't track you across websites, so Do Not Track and Global Privacy Control signals don't change anything we do.

## 13. Changes to this policy

We may update this policy. We'll change the date and version at the top, post it at coreswaps.com/privacy, and for a material change, tell you in the App before your next Swap.

## 14. Contact

Privacy Officer, \\[Company\\] S.A., \\[Address\\], Panama City, Republic of Panama

Email: privacy@coreswaps.com
`;
