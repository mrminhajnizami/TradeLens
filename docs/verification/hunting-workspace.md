# Hunting Sheet release verification

The old Hunting Sheet selected records by collection and template filters. Named sheets using the same template shared the same result set. New rows now carry a persistent sheet identifier. Older products without a sheet identifier are accessible in the main sheet and Product Database. Older supplier and competitor records remain available in their respective modules.

## URL and row layout

One Lucide URL control is used for editing records, the Hunting Sheet, previewing workbook links, and displaying link columns in record lists. URL actions sit to the right inside the field. The open action starts a new tab and the copy action writes the complete editable value. Invalid and empty URLs disable both actions. Copy feedback uses the same icon space.

<table>
  <tr><th>Before · light</th><th>After · light</th></tr>
  <tr>
    <td><img src="before-light.png" alt="Before in light theme with the action text beneath the populated URL inputs and an uneven row height"></td>
    <td><img src="after-light.png" alt="After in light theme with inline link and copy icons and rows of equal height"></td>
  </tr>
  <tr><th>Before · dark</th><th>After · dark</th></tr>
  <tr>
    <td><img src="before-dark.png" alt="Before in dark theme with the link actions on a second line"></td>
    <td><img src="after-dark.png" alt="After in dark theme with compact URL actions and centered content"></td>
  </tr>
</table>

Click an image to inspect it at full size. Screenshots use disposable test records at 100% zoom. Chromium layout checks passed at 80%, 90%, 100%, 110%, and 125% in light and dark themes. The test compared populated, empty, saved and unsaved rows, verified 34 CSS-pixel controls and matching vertical centers, and checked that the grid could scroll horizontally when narrower than its columns.

## Sheet management and workbook import

- Each new sheet starts empty. Duplicating a structure also starts empty. Duplicating with records creates new identifiers. Copy and move operate on selected records within the same record type.
- Marketplace fee and ad rate can be entered once per sheet. New rows inherit those rates. Changing the default can update existing inheriting rows and recalculate research estimates. Individual overrides remain editable. The Sheet defaults panel can reset selected records to the default.
- For a single workbook tab, select the destination sheet before import. For several tabs, choose separate-sheet import and review each tab’s mappings, currency and errors. Each selected tab gets a separate sheet. Invalid rows are excluded. Use the row correction controls or download the error report to review them.
- The uploaded workbook’s Ali express AU tab produced one valid AUD record with its eBay fee detected from the formula. The USA tab produced 26 valid rows when Marketplace fee format was set to currency amount.

## Storage, deployment, and guide

- The existing browser database and version were retained. A same-origin production build update was tested with a pre-existing record. Backups retain sheet configuration and record memberships. Export a JSON backup before clearing browser data.
- The in-app User Guide now has searchable instructions and worked examples for Hunting Sheets, sourcing, finances, spreadsheet imports, backup, operations, and reporting.
- Supabase email/password flows, account settings, cloud record preferences, and local migration are included in the source. The production cloud configuration is blank. Live signup, verification email delivery, password recovery, cloud migration, and synchronization between two devices require a configured project. Local PostgreSQL tests verified owner isolation, private attachment policies, and atomic sheet and preference writes. See [deployment and Free project setup](../deployment.md).
- Cloud saves require an active connection. The local workspace continues to support offline operation. The release adds no paid service requirement.

[Open the production Hunting Sheet](https://jovial-beignet-3d3db3.netlify.app/hunting-sheet)
