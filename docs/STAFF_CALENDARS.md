# Staff calendars: the rules

Tikka Plus, phase 5, first part (docs/PLUS_PHASES.md). Written and built 23 Dec 2026. Team pay comes next and reads the same thing: who did each job.

## What it's for

A salon with three stylists sees that Bisi has the 2pm and Tola is free, and each stylist sees their own day.

## How it works

1. **The owner names the people who do the work** (Settings → Team → Who does the work). Just a name; many stylists have no email. The owner can add themselves.
2. **Each booking can say who's doing it.** Calendar and Today show "With Bisi" or **Who's doing it?** The list puts free people first and says what the others have then. Add booking asks it too, and it's always optional.
3. **The owner can look at one person's bookings** on Calendar, or the ones nobody has yet.
4. **Staff who sign in see their own day** once the owner says "This is Tola's sign-in". Under the code box, Redeem shows their bookings today and the next 7 days, with Everyone today a tap away.

## The rules

- **Every booking is the owner's unless someone else is picked** (24 Dec 2026, below).
- **One person, two bookings at once:** Tikka says so and asks. The owner can go ahead (one stylist often has two heads going). A booking moved later on top of another shows the same warning on its card.
- **How many customers at once doesn't change.** That number still decides which times are free.
- **Staff never see phone numbers or home addresses**, as before (rule 4). Only the owner names people and gives out bookings.
- **Taking someone off** clears their name from bookings still to come and keeps it on past ones. Removing a staff sign-in keeps the person.
- **Tikka Plus** is needed to add people and give out bookings. When it ends, names already there stay, and taking a name off always works.

## Staff look after their own day (second part, 23 Dec 2026)

`supabase/migrations/20261231840000_staff_own_day.sql`, test 180.

1. **Invite by name.** Settings → Team → **Invite** next to a name opens the owner's WhatsApp with a written message and one link. No email needed: whoever opens the link first joins, once, within 7 days, and their sign-in is put on their name by itself. Sending again sends the same link. Taking the name off the list kills the link. Counts towards the staff limit like an email invite.
2. **Their day comes first.** Staff on the list open on "Hi Tola": alerts, their bookings today and the next 7 days, their days off, then the code box. A scanned Tikka still opens on its code.
3. **Alerts on their phone** when the owner gives them a booking, moves it, cancels it or gives it to someone else, and when the customer moves or cancels it. First name, service and time, never a number. Kept in `staff_push_subscriptions`, apart from the owners' phones, so owners' alerts can never reach staff. Leaving the team stops them.
4. **Days off.** Staff add a day, several days or some hours, only for themselves; the owner can for anyone (Change → days off). The owner gets a push ("Tola is off Fri 26 Dec", and how many bookings they have then). The person shows as **Off** when giving out a booking, and Tikka asks before giving them one. A booking they already have stays theirs, with a note on its card, until the owner gives it to someone else.

Days off don't change the times customers can book: how many customers at once does that.

## Customers choose who they want (third part, 24 Dec 2026)

`supabase/migrations/20261231910000_choose_person.sql`, test 187.

1. **The owner turns it on**: Settings → Team → Who does the work → **Let customers choose who they want** (from two people; Tikka Plus). Off by default. Change next to a name says what customers can book them for: everything, or only some services (kept by the service's name).
2. **The customer sees one row above the free times**: "Who would you like? Amaka · Tola · Anyone". The owner is already chosen, so it adds no step. Choosing Tola leaves only the times Tola is free (bookings, gaps and days off). It shows only when two or more people do that service, and never for whole days or quotes.
3. **The booking comes in with Tola on it**, or it isn't made at all. Tola gets the alert once it's really booked. "With Tola" is on the check screen and the pass, and moving it from the pass only offers Tola's times.
4. **If the owner gives it to someone else**, the card says "Bisi chose Tola" with **Tell Bisi it's Ada now** (from the owner's own WhatsApp) until it's tapped.
5. **Anyone** goes to the owner when they're free and do that service, else nobody, and the owner decides. The owner is picked first; Anyone is last.

How many customers at once still decides whether the business has a free time, so with 3 people and "1 at a time" a second person can't be booked: the switch says so and links to the setting. A deposit's hold keeps Tola's time too; if it runs out, someone else books Tola and the first customer pays late, the booking stays and the owner decides who does it.

The browser only gets names, what each person does and when they're taken, never why or by whom.

## The owner is the default (24 Dec 2026)

Every business so far is one person, and they had to put their own name on each booking by hand. Now (`supabase/migrations/20261231920000_owner_default.sql`, test 188):

- The owner is on the list from the start (`private.add_owner_person()`, first, their account name until they change it), with no Tikka Plus needed.
- **Working alone**, every booking is theirs, wherever it came from: the card says "With Amaka" and there's nothing to pick, no filter, and customers see no "Who would you like?".
- **With others on the list**, a booking with nobody picked goes to the owner if they do that service and are free then, else to nobody (`private.default_person()`, mirrored by `defaultPerson()`).
- Taking someone off gives their bookings to come to the owner when they're free. The only person on the list can't come off.
- The migration also puts the owner on every booking that had nobody, where they work alone.
