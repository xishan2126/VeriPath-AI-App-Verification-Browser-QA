# VeriPath GitHub Action

Composite GitHub Action for running VeriPath user journeys in CI and uploading redacted `.veripath/runs/` evidence bundles (HTML report, Markdown summary, JSON report, manifest, failure screenshots, and traces).

## Example usage

```yaml
- uses: ./integrations/github-action
  with:
    config: veripath.config.yml
    url: http://127.0.0.1:3000
    profile: quick
```
