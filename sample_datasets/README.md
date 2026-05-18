# Sample Datasets For No-Code IoT ML

This folder contains three ready-to-use datasets, each split into:
- train.csv (80%)
- new_data_with_target.csv (20%)
- new_data_unlabeled.csv (classification/regression only)

## 1) Classification: classification_income
Target: income_high (yes/no)

## 2) Regression: regression_house_price
Target: price_usd (numeric)

## 3) Clustering: clustering_customer_segments
No required target.
Note: latent_segment is an optional reference label; for unsupervised clustering, exclude it from selected features.

## Suggested testing flow
1. Upload train.csv and train/tune a model.
2. Upload new_data_with_target.csv to retrain/validate or compare metrics.
3. Upload new_data_unlabeled.csv for future inference flows.
