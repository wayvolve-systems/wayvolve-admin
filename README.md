# Wayvolve Admin

PROJECT CONTEXT

You are planning the private administration dashboard for Wayvolve,

an AI systems, AI voice-agent, business automation, consulting and

website-development agency.

Project name:

Wayvolve Admin

Future production domain:

admin.wayvolve.com

Current environment:

Development only

Connected backend:

The existing external Supabase project named wayvolve-development,

inside the Supabase organization Wayvolve Systems.

This will be an internal business administration application.

It is not a public customer website.

CURRENT APPLICATION STACK

Use the existing stack generated for this new Lovable project.

The expected current Lovable stack is:

- TanStack Start with server-side rendering

- React

- TypeScript

- Tailwind CSS

- External Supabase for database, authentication, storage and Edge Functions

Do not migrate the project to another framework.

Do not replace the generated project architecture.

Confirm the actual detected project stack in your response.

VISUAL REFERENCES

The attached screenshots are from the existing public Wayvolve website.

The public website is located in another Lovable workspace. You cannot

directly inspect or reference its project files, source code or chat

history. Do not claim that you accessed them.

Use the attached screenshots as the primary visual reference for the

Wayvolve Admin dashboard.

Study and document the visual language shown in the screenshots,

including:

- black and near-black background shades

- surface and panel colours

- white and muted-grey typography hierarchy

- font sizing and weight

- border colour and thickness

- border radius

- button shape and dimensions

- navigation styling

- logo treatment

- card layout

- section spacing

- form-control styling

- hover and focus behaviour

- desktop layout

- tablet layout

- mobile layout

The Admin dashboard should clearly belong to the same Wayvolve brand,

but it must remain an efficient administration application.

Translate the public website identity into appropriate dashboard

components such as:

- authentication screens

- sidebar navigation

- mobile navigation

- top header

- statistic cards

- tables

- search controls

- filters

- forms

- drawers

- modals

- confirmation dialogs

- status badges

- activity timelines

- charts

- empty states

- error states

- loading states

Do not copy the public website page structure literally.

Do not introduce:

- purple

- violet

- bright gradients

- blue gradients

- glassmorphism

- colourful template styling

- excessive animation

- decorative effects that reduce readability

Use animation only when it improves navigation, feedback or clarity.

EXISTING DATABASE

The connected Supabase database has already been created through reviewed

and tracked SQL migrations.

The expected public-schema tables are:

1. profiles

2. user_roles

3. leads

4. lead_notes

5. lead_tasks

6. lead_activity

7. lead_submission_attempts

8. automation_events

9. testimonials

10. case_studies

11. faqs

12. systems

13. industry_tags

14. voice_samples

15. site_settings

16. content_revisions

17. audit_logs

Expected Storage buckets:

- wayvolve-public-media

- wayvolve-private-media

Expected application roles:

- owner

- administrator

- sales

- content_editor

- viewer

Do not assume that this list is correct merely because it is written

here. Inspect the connected Supabase project and report:

- which expected objects are detected

- which expected objects are missing

- which additional objects exist

- any relationship or permission mismatch

Treat the connected database schema and existing RLS policies as the

technical source of truth.

PLAN-ONLY RULES

This step is strictly for inspection, architecture and planning.

Do not make any application-code change.

Do not:

1. Create, alter, rename, replace or delete a database table.

2. Create, alter, rename or delete a database column.

3. Create or modify an enum.

4. Create or modify a database function.

5. Create or modify a trigger.

6. Create or modify an index.

7. Create or modify an RLS policy.

8. Create or modify a Storage bucket.

9. Generate a Supabase migration.

10. Apply a Supabase migration.

11. Run destructive SQL.

12. Insert seed data.

13. Insert fake leads.

14. Insert fake testimonials.

15. Insert fake case studies.

16. Insert fake clients.

17. Insert fake statistics or performance claims.

18. Create authentication users.

19. Enable public signup.

20. Enable Lovable Cloud.

21. Replace the connected Supabase project.

22. Create another Supabase project.

23. Connect GitHub.

24. Publish or deploy the application.

25. Connect a custom domain.

26. put a Supabase secret key or service-role key in frontend code.

27. Hardcode administrator email addresses or passwords.

28. Expose secrets, tokens or credentials in logs.

29. Modify files in this step.

Do not present an “Implement plan” action until the planning response

has been reviewed and approved.

AUTHENTICATION AND SECURITY REQUIREMENTS

The future application must use invite-only administration access.

It must ultimately support:

- secure email and password login

- no public signup page

- no public account creation

- password reset

- secure reset redirects

- protected private routes

- persistent session handling

- session-expiry handling

- sign-out

- TOTP multi-factor authentication

- MFA enrollment

- MFA challenge

- MFA recovery process planning

- unauthorized-access handling

- inactive-user handling

- role-based authorization

- permission enforcement through Supabase RLS

- permission enforcement in server-side operations

- UI visibility based on role

- no reliance on hidden buttons as the only security control

- safe error messages that do not reveal sensitive information

- prevention of open redirects

- protection against accidental secret exposure

Do not implement authentication in this planning step.

ROLE EXPECTATIONS

Inspect the actual schema and RLS policies before confirming permissions.

At a conceptual level, evaluate this model:

Owner:

- Complete administrative access

- Manage users and roles

- Manage all leads

- Manage all content

- View audit logs

- View automation events

- Manage site settings

Administrator:

- Manage leads and operational content

- Manage most users where permitted

- Manage testimonials, FAQs, systems, voice samples and case studies

- View audit and automation information where permitted

- Must not perform owner-only actions unless the database allows it

Sales:

- View permitted leads

- Update permitted leads

- Add and update permitted lead notes

- Add and update permitted follow-up tasks

- View lead activity relevant to their work

- No content-management or user-role administration

Content Editor:

- Read internal content

- Create and update permitted content

- Work with draft and published content

- No lead access unless explicitly allowed

- No user-role administration

Viewer:

- Read-only access to permitted internal information

- No create, update or delete actions

Do not invent permissions that conflict with the connected RLS policies.

REQUIRED FUTURE FUNCTIONALITY

The completed dashboard must ultimately support the following modules.

1. Authentication

- Login

- Forgot password

- Reset password

- MFA setup

- MFA verification

- Unauthorized page

- Session-expired state

- Sign-out

2. Dashboard overview

- New-lead count

- Total-lead count

- Qualified-lead count

- Meeting-booked count

- Won-lead count

- Pending follow-up count

- Recent lead activity

- Recent tasks

- Recent content changes

- Automation status summary

Statistics must come from real database records.

Never display invented values.

3. Lead management

- Lead table

- Search

- Filters

- Sorting

- Pagination

- Lead-status filtering

- Priority filtering

- Service filtering

- Date filtering

- Assigned-staff filtering

- Lead detail page

- Contact information

- Business information

- Requested services

- Challenge or enquiry details

- Lead source

- Status

- Priority

- Assignment

- Internal notes

- Follow-up tasks

- Lead activity timeline

- Safe empty states

- Loading states

- Error states

Expected lead stages should be evaluated against the schema, including:

- New

- Contacted

- Qualified

- Meeting Booked

- Proposal Sent

- Won

- Lost

- Spam

Do not change database enum or status values during planning.

4. Testimonials

- List

- Search

- Filter

- Create

- Edit

- Preview

- Publish

- Unpublish

- Featured state

- Display order

- Client name

- Role

- Company

- Quote

- Rating where supported

- Location where supported

- Client image

- Company logo

- Category

- Consent confirmation

- Measurable results where supported

Never generate fake testimonials.

5. Case studies

- List

- Create

- Edit

- Preview

- Publish

- Unpublish

- Draft management

- Featured state

- Ordering

- Content revision awareness

6. FAQs

- List

- Create

- Edit

- Publish

- Unpublish

- Category

- Display order

7. AI systems and services

- List

- Create

- Edit

- Publish

- Unpublish

- Ordering

- Public visibility

- Service information

8. Industry tags

- List

- Create

- Edit

- Activate or deactivate where supported

- Ordering where supported

9. Voice samples

- Language

- Agent name

- Use case

- Audio-file reference

- Metadata

- Publish and unpublish

- Display order

- Storage integration

10. Site settings

- Public contact details

- Footer information

- Business details

- Social links where supported

- Other public settings already represented in the schema

11. User and role management

- List authorized users

- Display account status

- Display role

- Change role only when permitted

- Activate or deactivate where supported

- Prevent unsafe self-demotion

- Prevent removal of the final owner

- Require confirmation for sensitive actions

12. Audit and automation

- Read-only audit history

- Actor

- Action

- Entity

- Timestamp

- Safe metadata display

- Automation-event status

- Failure details

- Retry status where available

- No exposure of secrets or confidential payloads

13. Content workflow

Where supported by the schema:

- Draft

- Preview

- Publish

- Unpublish

- Revision history

- Featured content

- Display order

- Confirmation before destructive actions

USER EXPERIENCE REQUIREMENTS

The future application must include:

- responsive desktop, tablet and mobile layouts

- keyboard-accessible navigation

- visible focus states

- semantic HTML

- accessible labels

- useful validation messages

- confirmation before destructive actions

- success and failure notifications

- loading skeletons where appropriate

- empty states with clear next actions

- retry options for recoverable failures

- unsaved-change warnings

- disabled states during form submission

- protection against duplicate submissions

- clear timestamps

- consistent date and time formatting

- consistent status badges

- understandable language for non-technical staff

DATA AND PERFORMANCE REQUIREMENTS

Plan for:

- server-side or database-backed pagination for large datasets

- debounced search where appropriate

- minimal unnecessary data fetching

- no downloading of all leads merely to count or filter them

- query keys and cache invalidation where applicable

- safe handling of network failures

- avoidance of N+1 query patterns

- avoidance of exposing unnecessary columns

- file-type and file-size validation

- secure Storage paths

- separation of public and private media

- no customer data in browser console logs

- no sensitive values in analytics

- no fake dashboard values

PLANNING RESPONSE FORMAT

Return the response using exactly these sections:

A. Project and stack detected

- Detected project stack

- Connected backend

- Connected Supabase organization

- Connected Supabase project

- Whether any conflicting backend is detected

B. Visual-system analysis

- Background tokens

- Surface tokens

- Border tokens

- Text tokens

- Typography scale

- Spacing scale

- Border-radius scale

- Button styles

- Input styles

- Table styles

- Badge styles

- Navigation styles

- Responsive behaviour inferred from screenshots

C. Database inventory

- Every detected table

- Important columns

- Primary keys

- Foreign-key relationships

- Relevant indexes

- Relevant functions

- Storage buckets

- Existing RLS structure

D. Schema comparison

- Expected objects detected

- Expected objects missing

- Unexpected objects detected

- Mismatches

- Features requested but unsupported by the existing schema

E. Proposed route map

Include the proposed URL for every page.

F. Proposed page structure

Describe the purpose and main content of every page.

G. Proposed component structure

Separate:

- layout components

- authentication components

- dashboard components

- lead components

- content-management components

- user-management components

- shared components

H. Role-permission matrix

Create a clear matrix for:

- owner

- administrator

- sales

- content_editor

- viewer

Base it on the detected schema and RLS policies.

I. Data-access plan

For each module, state:

- table or view used

- operation needed

- permitted roles

- pagination approach

- filtering approach

- important security constraints

J. Authentication plan

Include:

- invite-only flow

- login

- password reset

- MFA enrollment

- MFA challenge

- session handling

- unauthorized handling

- role loading

- inactive-user handling

K. Implementation stages

Divide implementation into small stages.

Each stage must include:

- exact scope

- routes affected

- tables used

- code expected to change

- database changes required

- tests required

- completion criteria

Database changes should be marked “None” unless a genuine schema mismatch

is identified. Do not generate migrations.

L. Security test plan

Include tests for:

- anonymous visitor

- authenticated user without a role

- viewer

- content editor

- sales user

- administrator

- owner

- direct URL access

- direct Supabase API access

- unauthorized insert

- unauthorized update

- unauthorized delete

- private Storage access

- session expiry

- MFA enforcement

M. Accessibility and responsive test plan

N. Risks, assumptions and unresolved questions

O. Recommended first implementation stage

Recommend only the first small build stage.

Do not implement it.

FINAL INSTRUCTION

Return the plan only.

Do not create files.

Do not modify code.

Do not modify Supabase.

Do not generate SQL.

Do not apply a migration.

Do not publish.

Do not connect GitHub.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ee5e3b23-2c2f-4995-8fdc-376a6dbde6ff).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
