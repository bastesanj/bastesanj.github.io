# Catalog and collection

The production catalog is `data/catalog.json` and follows `data/catalog.schema.json` (JSON Schema Draft 2020-12). The current programs for line-specific offers have a separate `data/programs.json` registry. Data in the automated tests never goes into either file.

| Operator | Primary source and scope |
| --- | --- |
| MCI | [Official Notrino purchase listing](https://mci.ir/internet-plans) and [official Hamrahi terms](https://mci.ir/setare1000). The collector reads public listed products, visible volumes, SIM eligibility, purchase menus, and the displayed fair-use cap. The public unlimited listing has conflicting HTML filter metadata, so the visible 80 GB policy is used. The platform applies 10% as the MCI purchase tax based on the operator's published rules. The USSD may open a menu. |
| Irancell | [Official mobile product page](https://irancell.ir/o/1001/mobile-internet-packages) and its anonymous catalog GET. The collector discovers the product group from the page, validates product structure, and reads the VAT in each item. One initial entry has conflicting title and machine classification and is flagged unverified. Cost-per-use subscriptions are displayed but excluded from the optimizer, and Friday offers with uncertain purchasing conditions require further evidence. |
| Rightel | [Official packages page](https://package.rightel.ir/packagesList). The purchase site timed out and the main site returned a block page during initial verification. The collector fails closed when the official format cannot be identified. An official verification from a permitted connection is needed to confirm the format and purchasing terms. Use manual reviewed import when the operator makes the offers visible on a permitted network. |
| Personalized offers | [MCI Hamrahi](https://mci.ir/setare1000) and [Irancell offers](https://irancell.ir/packages). Program guides are listed separately. Actual quantities and amounts depend on the line and can be entered privately in the quiz. |

Market references examined for research included [Trafit](https://trafit.ir/internet), [NetSaver](https://netsaver.teledark.ir/internet/sim) and [Netyab](https://netyab.vercel.app/packages). Production prices were taken from the primary operator sources.

Volumes use the operator's published package quantities, normalized to MB. `quotas[].hours` is a Tehran local minute-of-day interval with an exclusive end, or `null` for all hours. Overnight intervals can wrap past midnight. `domesticPermille` is the fraction charged against volume for applicable domestic destinations. The default setting models full-price traffic. Daily and short packages use elapsed days. MCI published month labels are modeled as fixed 30-day multiples.

Prices are integer toman. `excluded` requires a tax rate in basis points, with 1000 representing 10%, and `included` is already the final charge. Unknown terms use `null`, `unknown`, or an explicit status. Active offers with limited eligibility may be listed without participating in the optimizer. Market statistics derive only from active, all-hours regular packages with a known final price.

## Refresh and review

```sh
python -m scripts.catalog refresh
python -m scripts.catalog refresh --operator mci --operator irancell
python -m scripts.catalog validate
# Use a reviewed JSON array of package records and an official source.
python -m scripts.catalog import --operator rightel --input /path/to/reviewed-rightel.json
```

Refresh checks each operator independently and validates each candidate catalog before replacing its records. A timeout, blocked access, malformed feed or unexpectedly large drop keeps the previous valid list and last successful check timestamp. Deletion requires two healthy complete observations that are at least six hours apart. Manual imports are partial observations, preserve unseen rows and mark input as reviewed. Review provenance before importing. User issue submissions do not become source files automatically.

Inspect the diff and verify representative entries before committing a manual snapshot. For copying the latest published catalog to a local branch, download the last successful workflow's `gigyar-catalog` artifact to a temporary location, run `python -m scripts.catalog restore --input /path/to/catalog.json`, validate, and review the diff before committing under your own identity. This preserves observed history across the artifact expiry window. Rights and attribution are covered in the [data policy](data-policy.md).
