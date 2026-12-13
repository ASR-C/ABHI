import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail, MessageCircle, Clock } from 'lucide-react';
import { Newsletter } from './Home';

const storyImage = 'https://images.pexels.com/photos/27893069/pexels-photo-27893069.jpeg?auto=compress&cs=tinysrgb&w=1400';

export function About() {
  return (
    <div>
      <section className="bg-ivory-dark">
        <div className="container-page py-16 sm:py-24 text-center">
          <p className="eyebrow mb-4">About Us</p>
          <h1 className="mx-auto max-w-2xl font-serif text-4xl sm:text-5xl font-medium leading-tight">
            Personal things, made properly
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-[15px] leading-relaxed text-charcoal/70">
            Abhishree Enterprises is a Bengaluru-based custom merchandise studio helping people across India turn
            photographs, names and ideas into products worth keeping.
          </p>
        </div>
      </section>

      <section className="container-page grid items-center gap-10 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16">
        <div className="aspect-[4/3] overflow-hidden">
          <img src={storyImage} alt="Screen printing in the studio" loading="lazy" className="h-full w-full object-cover" />
        </div>
        <div>
          <h2 className="font-serif text-3xl font-medium leading-tight">From a single print to a thousand gifts</h2>
          <p className="mt-5 text-[15px] leading-relaxed text-charcoal/70">
            What began as a small printing desk has grown into a full custom merchandise studio serving birthdays,
            weddings, farewells, festivals and corporate events across India.
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-charcoal/70">
            Every product we ship is printed one at a time. Your design is checked by our team against the preview you
            approved, printed with fade-resistant inks, and packed in gift-ready packaging. If it is not something we
            would happily gift ourselves, it does not leave the studio.
          </p>
        </div>
      </section>

      <section className="bg-ivory-dark">
        <div className="container-page grid gap-10 py-16 sm:grid-cols-3 sm:py-20">
          {[
            { title: 'Quality first', body: 'Bio-washed fabrics, sublimation-fired ceramics and UV-stable inks — chosen to survive daily use, not just the unboxing.' },
            { title: 'Made for India', body: 'UPI and Cash on Delivery, PIN-code delivery checks, WhatsApp support and festival collections timed to the Indian calendar.' },
            { title: 'Yours, exactly', body: 'Live previews before you order and a design team that reviews every file. What you see is what we print.' },
          ].map((v) => (
            <div key={v.title}>
              <h3 className="font-serif text-xl">{v.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-charcoal/70">{v.body}</p>
            </div>
          ))}
        </div>
      </section>

      <Newsletter />
    </div>
  );
}

export function Contact() {
  return (
    <div className="container-page max-w-3xl py-10 sm:py-14">
      <div className="mb-10">
        <p className="eyebrow mb-3">Contact</p>
        <h1 className="font-serif text-3xl sm:text-4xl font-medium">We are here to help</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          { icon: Phone, title: 'Call Us', lines: ['+91 98765 43210', 'Mon–Sat, 10 am – 7 pm IST'] },
          { icon: MessageCircle, title: 'WhatsApp', lines: ['+91 98765 43210', 'Fastest replies — usually within hours'] },
          { icon: Mail, title: 'Email', lines: ['hello@abhishreeenterprises.in', 'For orders, bulk & corporate queries'] },
          { icon: MapPin, title: 'Studio', lines: ['12, Commercial Street', 'Bengaluru 560001, Karnataka'] },
        ].map(({ icon: Icon, title, lines }) => (
          <div key={title} className="border border-charcoal/10 bg-white p-6">
            <Icon size={20} strokeWidth={1.4} className="text-bronze" />
            <h2 className="mt-4 font-serif text-lg">{title}</h2>
            {lines.map((l) => (
              <p key={l} className="mt-1 text-sm text-charcoal/60">{l}</p>
            ))}
          </div>
        ))}
      </div>

      <div className="mt-10 border border-charcoal/10 bg-white p-7">
        <h2 className="flex items-center gap-2 font-serif text-xl">
          <Clock size={18} className="text-bronze" /> Order &amp; bulk enquiries
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-charcoal/70">
          For customized bulk orders — wedding favours, company merchandise, event giveaways — message us on WhatsApp
          with your product, quantity and deadline. We will share a quote and a design mockup within one working day.
        </p>
        <a href="https://wa.me/919876543210" target="_blank" rel="noopener noreferrer" className="btn-primary mt-6">
          <MessageCircle size={15} /> Message on WhatsApp
        </a>
      </div>
    </div>
  );
}

const policyContent: Record<string, { title: string; body: string[] }> = {
  shipping: {
    title: 'Shipping Policy',
    body: [
      'We deliver across India through reputed courier partners. Orders are dispatched within 2-3 working days (customized items may take 3-5 working days for production before dispatch).',
      'Shipping is free on orders above Rs 999. Below that, a flat Rs 79 is charged. Cash on Delivery is available for orders up to Rs 5,000.',
      'Delivery timelines are estimates: typically 3-7 working days after dispatch, depending on your PIN code. You will receive tracking details once shipped.',
    ],
  },
  returns: {
    title: 'Returns & Refunds',
    body: [
      'Customized products are made to order and can be returned only if they arrive damaged, defective, or differ from the approved design preview. Please share photographs within 48 hours of delivery via WhatsApp or email.',
      'Non-customized products can be returned within 7 days of delivery in unused, original packaging.',
      'Approved refunds are initiated to the original payment method within 5-7 working days. For Cash on Delivery orders, refunds are made via bank transfer.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    body: [
      'We collect only the information needed to fulfil your order: name, contact details, delivery address, and the images you upload for customization.',
      'Uploaded images are used solely to produce your products and are stored securely. We never share your personal information with third parties except our delivery and payment partners, to the extent required to serve your order.',
      'You may request deletion of your account data at any time by emailing hello@abhishreeenterprises.in.',
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    body: [
      'By placing an order on this website you agree to provide accurate information and to use uploaded content that you own or have the right to print. We reserve the right to refuse designs that are unlawful or infringing.',
      'Prices are listed in Indian Rupees and include applicable taxes unless stated otherwise. Order confirmation is subject to product availability and successful payment verification.',
      'Product colours may vary slightly between screen and print due to display differences. Customized items are covered by our damage/defect policy described in the Returns & Refunds section.',
    ],
  },
};

export function PolicyPage({ slug }: { slug: string }) {
  const policy = policyContent[slug];
  return (
    <div className="container-page max-w-2xl py-10 sm:py-14">
      <p className="eyebrow mb-3">Information</p>
      <h1 className="font-serif text-3xl sm:text-4xl font-medium mb-8">{policy.title}</h1>
      <div className="space-y-5 text-sm leading-relaxed text-charcoal/70">
        {policy.body.map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <p className="mt-10 text-xs text-charcoal/50">
        Questions? <Link to="/contact" className="text-bronze">Contact us</Link>.
      </p>
    </div>
  );
}
