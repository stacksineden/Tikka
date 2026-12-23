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

- **A booking from the page comes in with nobody on it.** The owner gives it out. Customers don't pick a person yet.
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

## Not in this part

Customers choosing their stylist.
