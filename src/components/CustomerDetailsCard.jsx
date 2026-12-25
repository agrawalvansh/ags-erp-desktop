import React from 'react';

// ONE look for the "customer details" block of the Invoice page and the Quick Sale page (they were two different designs):
// a white card with the same spacing / shadow, and 44 px grey fields that turn white with a blue ring on focus.
// Both pages use these two pieces, so a change here changes both. The labels stay in the pages (plain `<label htmlFor>` with the
// same class as the page's "Product Name" label — a unit test guards that); behaviour (customer search, optional fields) stays there too.
export const customerInputClass =
  'w-full py-3 px-4 bg-[#F2F4F6] border-none rounded-lg text-sm font-medium text-[#191C1E] placeholder:font-normal placeholder:text-[#64748B] focus:bg-white focus:ring-2 focus:ring-[#004AC6]/15 transition-all';

/** The card: same spacing and shadow on both pages. */
const CustomerDetailsCard = ({ ariaLabel, children }) => (
  <section aria-label={ariaLabel} className="px-4 sm:px-8 py-6 print:py-3">
    <div className="bg-white p-6 rounded-xl shadow-sm border border-[#C3C6D7]/10 flex flex-wrap gap-6 items-end">{children}</div>
  </section>
);

export default CustomerDetailsCard;
